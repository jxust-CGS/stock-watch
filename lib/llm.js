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

  async function complete({ provider, model, system, prompt, maxTokens = 1600, temperature = 0.4, purpose = '', timeoutMs = CALL_TIMEOUT_MS }) {
    if (!provider || !model) throw new Error('尚未选择大模型，请在任务配置里选择模型')
    const llm = service()
    const controller = new AbortController()
    const budgetMs = Math.max(5_000, Number(timeoutMs) || CALL_TIMEOUT_MS)
    const timer = setTimeout(() => controller.abort(), budgetMs)
    const started = Date.now()
    let text = ''
    let failure = null
    let usage = null
    let truncated = false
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
      if (record) {
        record({
          at: Date.now(),
          provider,
          model,
          purpose,
          ms: Date.now() - started,
          ok: false,
          error: reason.slice(0, 200),
          usage,
          ...estimateCost(model, usage, prices()),
        })
      }
      throw new Error(`模型调用失败：${reason}`)
    } finally {
      clearTimeout(timer)
    }
    if (failure) {
      if (record) {
        record({
          at: Date.now(),
          provider,
          model,
          purpose,
          ms: Date.now() - started,
          ok: false,
          error: String(failure).slice(0, 200),
          usage,
          ...estimateCost(model, usage, prices()),
        })
      }
      throw new Error(`模型调用失败：${failure}`)
    }
    const output = text.trim()
    if (truncated) {
      if (record) {
        record({
          at: Date.now(),
          provider,
          model,
          purpose,
          ms: Date.now() - started,
          ok: false,
          error: '模型输出被截断（达到 maxTokens 上限）',
          usage,
          ...estimateCost(model, usage, prices()),
        })
      }
      const error = new Error('模型输出被截断（达到 maxTokens 上限）')
      error.code = 'truncated'
      throw error
    }
    if (!output) throw new Error('模型没有返回内容')
    if (record) {
      record({
        at: Date.now(),
        provider,
        model,
        purpose,
        ms: Date.now() - started,
        ok: true,
        usage,
        ...estimateCost(model, usage, prices()),
      })
    }
    return output
  }

  return { listModels, complete, defaultSelection, available: () => Boolean(ctx.get('llm')) }
}
