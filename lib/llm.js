/**
 * Thin wrapper around the Host `llm` service.
 *
 * The plugin never stores API keys: it asks the running Harness which
 * providers/models are configured and streams through the same adapter the
 * chat UI uses, so keys, retries and proxies stay in one place.
 */

const MODEL_TTL_MS = 5 * 60_000
const CALL_TIMEOUT_MS = 120_000

/** CNY per 1M tokens; overridable through settings.cost.prices. */
export const DEFAULT_PRICES = {
  'deepseek-flash': { in: 0.5, out: 2 },
  'deepseek-v4-pro': { in: 4, out: 16 },
}

export function estimateCost(model, usage, prices = {}) {
  const table = { ...DEFAULT_PRICES, ...prices }
  const key = Object.keys(table).find((item) => String(model || '').includes(item))
  if (!key) return { cost: null, priced: false }
  const price = table[key]
  const input = Number(usage?.inputTokens) || 0
  const output = Number(usage?.outputTokens) || 0
  return {
    cost: Math.round(((input * price.in + output * price.out) / 1e6) * 1e4) / 1e4,
    priced: true,
  }
}

export function createLlmRunner(ctx, options = {}) {
  let cached = null
  const record = typeof options.record === 'function' ? options.record : null
  const prices = typeof options.prices === 'function' ? options.prices : () => ({})

  function service() {
    const llm = ctx.get('llm')
    if (!llm || typeof llm.stream !== 'function') {
      throw new Error('当前环境未提供大模型服务（llm），请确认 DSH 版本或登录状态')
    }
    return llm
  }

  function defaultSelection() {
    try {
      const selector = ctx.get('agentDefaultModel')
      const selection = selector?.currentSelection?.()
      if (selection && (selection.provider || selection.providerId) && (selection.model || selection.modelId)) {
        return {
          provider: String(selection.provider || selection.providerId),
          model: String(selection.model || selection.modelId),
        }
      }
    } catch {
      // The selector is optional; a missing default simply leaves the task unconfigured.
    }
    return null
  }

  async function listModels(force = false) {
    if (!force && cached && Date.now() - cached.at < MODEL_TTL_MS) return cached.value
    const llm = service()
    const providers = llm.listProviders() || []
    const value = { providers: [], default: defaultSelection(), fetchedAt: Date.now() }
    for (const provider of providers) {
      try {
        const models = await llm.listModels(provider.id)
        value.providers.push({
          id: provider.id,
          name: provider.name || provider.id,
          models: (models || []).map((model) => ({
            id: model.id,
            name: model.name || model.id,
            description: model.description || '',
          })),
        })
      } catch (error) {
        value.providers.push({
          id: provider.id,
          name: provider.name || provider.id,
          models: [],
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
    cached = { at: Date.now(), value }
    return value
  }

  const RETRY_LIMIT = 2
  const MAX_BUDGET = 8000

  async function streamOnce({ llm, provider, model, system, prompt, temperature, maxTokens, budgetMs }) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), budgetMs)
    let text = ''
    let usage = null
    let truncated = false
    let failure = ''
    try {
      const stream = llm.stream({
        provider,
        model,
        system,
        messages: [{ role: 'user', content: [{ type: 'text', text: String(prompt || '') }] }],
        temperature,
        maxTokens,
        signal: controller.signal,
      })
      for await (const chunk of stream) {
        if (!chunk || typeof chunk !== 'object') continue
        if (chunk.type === 'text-delta') text += String(chunk.text || '')
        else if (chunk.type === 'usage') {
          usage = {
            inputTokens: Number(chunk.usage?.inputTokens ?? chunk.usage?.input_tokens ?? 0) || 0,
            outputTokens: Number(chunk.usage?.outputTokens ?? chunk.usage?.output_tokens ?? 0) || 0,
          }
        } else if (chunk.type === 'finish') {
          const reason = chunk.reason || {}
          if (reason.kind === 'error' || reason.kind === 'aborted') {
            failure = reason.failure?.message || (reason.kind === 'aborted' ? '调用已取消' : '模型调用失败')
          } else if (reason.kind === 'max-tokens') {
            truncated = true
          }
        }
      }
    } catch (error) {
      const reason = controller.signal.aborted
        ? `调用超时（${Math.round(budgetMs / 1000)} 秒）`
        : error instanceof Error ? error.message : String(error)
      const failureError = new Error(`模型调用失败：${reason}`)
      failureError.usage = usage
      throw failureError
    } finally {
      clearTimeout(timer)
    }
    if (failure) {
      const failureError = new Error(`模型调用失败：${failure}`)
      failureError.usage = usage
      throw failureError
    }
    if (truncated) {
      const truncatedError = new Error('模型输出被截断（达到 maxTokens 上限）')
      truncatedError.code = 'truncated'
      truncatedError.usage = usage
      // 把已经生成的内容带出去：调用方可以拿它做降级（例如播报类输出截断后半截仍可读），
      // 而不是只能整段丢弃、把整次任务判失败。
      truncatedError.text = text.trim()
      throw truncatedError
    }
    const output = text.trim()
    if (!output) {
      const emptyError = new Error('模型没有返回内容')
      emptyError.code = 'empty'
      emptyError.usage = usage
      throw emptyError
    }
    return { text: output, usage }
  }

  async function complete({
    provider,
    model,
    system,
    prompt,
    maxTokens = 1600,
    temperature = 0.4,
    purpose = '',
    timeoutMs = CALL_TIMEOUT_MS,
    retries = RETRY_LIMIT,
  }) {
    if (!provider || !model) throw new Error('尚未选择大模型，请在任务配置里选择模型')
    const llm = service()
    const budgetMs = Math.max(5_000, Number(timeoutMs) || CALL_TIMEOUT_MS)
    const baseBudget = Math.max(200, Number(maxTokens) || 1600)
    const started = Date.now()
    let budget = baseBudget
    let attempt = 0
    let lastError = null
    while (true) {
      try {
        const result = await streamOnce({ llm, provider, model, system, prompt, temperature, maxTokens: budget, budgetMs })
        if (record) {
          record({
            at: Date.now(),
            provider,
            model,
            purpose,
            ms: Date.now() - started,
            ok: true,
            attempts: attempt + 1,
            usage: result.usage,
            ...estimateCost(model, result.usage, prices()),
          })
        }
        return result.text
      } catch (error) {
        lastError = error
        const retriable = error.code === 'truncated' || error.code === 'empty'
        if (!retriable || attempt >= retries) break
        attempt += 1
        budget = Math.min(MAX_BUDGET, Math.max(budget + 200, Math.round(budget * 1.6)))
        await new Promise((resolve) => setTimeout(resolve, 400))
      }
    }
    if (record) {
      record({
        at: Date.now(),
        provider,
        model,
        purpose,
        ms: Date.now() - started,
        ok: false,
        attempts: attempt + 1,
        error: String(lastError?.message || '模型调用失败').slice(0, 200),
        usage: lastError?.usage || null,
        ...estimateCost(model, lastError?.usage || null, prices()),
      })
    }
    throw lastError
  }

  return { listModels, complete, defaultSelection, available: () => Boolean(ctx.get('llm')) }
}
