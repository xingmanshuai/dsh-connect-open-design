// dsh-connect-open-design — host half.
// Multi-account OpenDesign (Vela) model provider + 5h Coding Plan quota state.
//
// Accounts are Vela logins: the default account is the normal ~/.amr/config.json
// (HOME), extra accounts live at ~/.dsh/open-design/accounts/<id>/.amr/config.json.
// Each Vela config supplies both the API key (runtimeKey) and the control key used
// to read the workspace billing preflight.
import { promises as fs, existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'

export const name = 'dsh-connect-open-design'
export const inject = ['piAiProviders', 'credentials', 'webServer']

const VELA_API = 'https://amr-api.open-design.ai/api/v1'
const PROVIDER = 'open-design'
const HOME = os.homedir()
const STATE_DIR = path.join(HOME, '.dsh', 'open-design')
const ACCOUNTS_FILE = path.join(STATE_DIR, 'accounts.json')
const ACCOUNTS_DIR = path.join(STATE_DIR, 'accounts')
const DEFAULT_REF = 'OPEN_DESIGN_AMR_KEY'
const VELA_BIN = process.env.OPEN_DESIGN_VELA_BIN
  || (process.platform === 'darwin' ? '/Applications/Open Design.app/Contents/Resources/open-design/bin/vela' : 'vela')

function fallbackModels() {
  return [
    {
      id: 'deepseek-v4.1-flash',
      name: 'DeepSeek V4.1 Flash (Open Design)',
      contextWindow: 328000,
      maxTokens: 128000,
      input: ['text', 'image'],
      reasoningEfforts: { off: 'off', low: 'low', high: 'high', max: 'max' },
    },
    {
      id: 'deepseek-v4.1-flash-1214',
      name: 'deepseek-v4.1-flash-1214',
      contextWindow: 1048000,
      maxTokens: 32000,
      input: ['text', 'image'],
      reasoningEfforts: { off: 'off', low: 'low', high: 'high', max: 'max' },
    },
  ]
}


let cachedModels = null
let modelsFetchedAt = 0
const MODELS_TTL_MS = 10 * 60 * 1000
const MODELS_API = 'https://amr-link.open-design.ai/v1/models'
const MODEL_NAME_OVERRIDES = {
  'deepseek-v4.1-flash': 'DeepSeek V4.1 Flash (Open Design)',
  'deepseek-v4.1-flash-1214': 'deepseek-v4.1-flash-1214',
}

function models() {
  return cachedModels || fallbackModels()
}

function mapApiModel(m) {
  if (!m || typeof m.id !== 'string' || !m.id) return null
  const meta = m.metadata || {}
  const contextWindow = Number(m.context_length ?? meta.context_limit ?? meta.context_budget) || 232000
  const maxTokens = Number(m.max_completion_tokens ?? meta.output_budget) || 32000
  const rawInputs = Array.isArray(m.architecture?.input_modalities) ? m.architecture.input_modalities : ['text']
  const input = Array.from(new Set(['text', ...rawInputs.filter((x) => x === 'text' || x === 'image')]))
  const model = {
    id: m.id,
    name: MODEL_NAME_OVERRIDES[m.id] || m.id,
    contextWindow,
    maxTokens,
    input,
  }
  if (m.supports_reasoning === true) model.reasoningEfforts = { off: 'off', low: 'low', high: 'high', max: 'max' }
  return model
}

async function refreshModels(account) {
  const cfg = account?._cfg
  if (!cfg?.runtimeKey) return false
  try {
    const res = await fetch(MODELS_API, {
      headers: { authorization: `Bearer ${cfg.runtimeKey}`, accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    const list = Array.isArray(data?.data)
      ? data.data.filter((m) => m && m.enabled !== false).map(mapApiModel).filter(Boolean)
      : []
    if (list.length === 0) return false
    const prev = JSON.stringify(cachedModels)
    cachedModels = list
    return JSON.stringify(list) !== prev
  } catch {
    return false
  }
}

function profileFor(account) {
  return {
    displayName: account.name ? `Open Design · ${account.name}` : 'Open Design',
    apiKeyEnv: account.apiKeyRef || DEFAULT_REF,
    api: 'openai-completions',
    baseURL: 'https://amr-link.open-design.ai/v1',
    defaultContextWindow: 232000,
    defaultMaxTokens: 32000,
    streamIdleTimeoutMs: 60000,
    reasoning: 'low',
    compat: { thinkingFormat: 'deepseek', supportsReasoningEffort: true, promptCacheKeyMode: 'enabled' },
    models: models(),
  }
}

function message(error) {
  return error instanceof Error ? error.message : String(error)
}

function sanitizeId(id) {
  return String(id).replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase()
}

function refFor(account) {
  return account.id === 'default' ? DEFAULT_REF : `OPEN_DESIGN_AMR_KEY_${sanitizeId(account.id)}`
}

async function readAmrConfig(home) {
  try {
    const text = await fs.readFile(path.join(home, '.amr', 'config.json'), 'utf8')
    const parsed = JSON.parse(text)
    return parsed?.profiles?.prod ?? null
  } catch {
    return null
  }
}

async function apiGet(token, url) {
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return await res.json()
}

async function discoverWorkspace(cfg) {
  const data = await apiGet(cfg.controlKey, `${VELA_API}/workspaces`)
  const items = Array.isArray(data?.items) ? data.items : []
  const pick = items.find((w) => w.isDefault) || items[0]
  if (!pick) throw new Error('no workspace')
  return { workspaceId: pick.workspaceId, workspaceName: pick.workspaceName }
}

const workspaceCache = new Map()
const WORKSPACE_TTL_MS = 5 * 60 * 1000

async function fetchWorkspaceList(cfg) {
  const data = await apiGet(cfg.controlKey, `${VELA_API}/workspaces`)
  const items = Array.isArray(data?.items) ? data.items : []
  return items.map((w) => ({
    id: w.workspaceId,
    name: w.workspaceName || w.workspaceId,
    type: w.workspaceType || null,
    isDefault: !!w.isDefault,
    role: w.role || null,
  }))
}

async function workspaceListFor(account) {
  if (!account?._cfg?.controlKey) return []
  const cached = workspaceCache.get(account.id)
  if (cached && Date.now() - cached.at < WORKSPACE_TTL_MS) return cached.list
  try {
    const list = await fetchWorkspaceList(account._cfg)
    workspaceCache.set(account.id, { at: Date.now(), list })
    return list
  } catch {
    return cached?.list || []
  }
}

let store = null
let activeId = null
let registration = null
let lastProfileKey = null
let ops = Promise.resolve()
const quotaCache = new Map()
const QUOTA_TTL_MS = 30000
const loginSessions = new Map()
const HISTORY_FILE = path.join(STATE_DIR, 'history.json')
let historyStore = null
let historyWrite = Promise.resolve()
const lastHistoryAt = new Map()

function serial(task) {
  const next = ops.then(task, task)
  ops = next.then(() => undefined, () => undefined)
  return next
}

async function loadStore(force = false) {
  if (store && !force) return store
  await fs.mkdir(ACCOUNTS_DIR, { recursive: true })
  let raw = {}
  try { raw = JSON.parse(await fs.readFile(ACCOUNTS_FILE, 'utf8')) } catch {}
  const baseList = Array.isArray(raw.accounts)
    ? raw.accounts.filter((a) => a && typeof a.id === 'string' && typeof a.home === 'string')
    : []
  if (!baseList.some((a) => a.id === 'default')) baseList.unshift({ id: 'default', home: HOME })
  try {
    const dirs = await fs.readdir(ACCOUNTS_DIR, { withFileTypes: true })
    for (const d of dirs) {
      if (!d.isDirectory() || baseList.some((a) => a.id === d.name)) continue
      const home = path.join(ACCOUNTS_DIR, d.name)
      if (existsSync(path.join(home, '.amr', 'config.json'))) baseList.push({ id: d.name, home })
    }
  } catch {}

  const accounts = []
  for (const base of baseList) {
    const a = { id: base.id, home: base.home, label: typeof base.label === 'string' && base.label.trim() ? base.label.trim() : undefined }
    const cfg = await readAmrConfig(a.home)
    if (cfg) {
      a._cfg = cfg
      a.email = cfg.user?.email || undefined
      a.name = a.label || cfg.user?.name || cfg.user?.email || a.id
      a.apiKeyRef = refFor(a)
      a.workspaceId = base.workspaceId || undefined
      a.workspaceName = base.workspaceName || undefined
      try { a.workspaces = await workspaceListFor(a) } catch { a.workspaces = [] }
      if (!a.workspaceId) {
        try {
          const w = a.workspaces.find((x) => x.isDefault) || a.workspaces[0] || await discoverWorkspace(cfg)
          a.workspaceId = w.id || w.workspaceId
          a.workspaceName = w.name || w.workspaceName
        } catch (error) {
          a.error = `workspace: ${message(error)}`
        }
      } else {
        const match = a.workspaces.find((w) => w.id === a.workspaceId)
        if (match && !a.workspaceName) a.workspaceName = match.name
      }
    } else {
      a.error = 'Vela 配置不存在（未登录或 home 不对）'
    }
    accounts.push(a)
  }

  let active = raw.active && accounts.some((a) => a.id === raw.active) ? raw.active : undefined
  if (!active) active = (accounts.find((a) => a._cfg) || accounts[0] || { id: 'default' }).id

  const autoSwitch = raw.autoSwitch !== false
  const publicAccounts = accounts.map((a) => ({
    id: a.id, home: a.home,
    ...(a.label ? { label: a.label } : {}),
    ...(a.name ? { name: a.name } : {}),
    ...(a.email ? { email: a.email } : {}),
    ...(a.workspaceId ? { workspaceId: a.workspaceId } : {}),
    ...(a.workspaceName ? { workspaceName: a.workspaceName } : {}),
  }))
  const data = `${JSON.stringify({ version: 1, active, autoSwitch, accounts: publicAccounts }, null, 2)}\n`
  try {
    if (await fs.readFile(ACCOUNTS_FILE, 'utf8') !== data) await fs.writeFile(ACCOUNTS_FILE, data, { mode: 0o600 })
  } catch {
    await fs.writeFile(ACCOUNTS_FILE, data, { mode: 0o600 })
  }

  store = { accounts, active, autoSwitch }
  activeId = active
  return store
}

async function syncCredentials(ctx, accounts) {
  for (const a of accounts) {
    if (!a._cfg?.runtimeKey || !a.apiKeyRef) continue
    try {
      const cur = await ctx.credentials.resolve(a.apiKeyRef)
      if (!cur || cur.value !== a._cfg.runtimeKey) await ctx.credentials.set(a.apiKeyRef, a._cfg.runtimeKey)
    } catch (error) {
      a.error = `credential: ${message(error)}`
    }
  }
}

function registerOrReplace(ctx, account) {
  const key = `${account.id}|${account.apiKeyRef || DEFAULT_REF}|${account.name || ''}`
  if (registration === null) {
    registration = ctx.piAiProviders.register(PROVIDER, profileFor(account))
    lastProfileKey = key
  } else if (key !== lastProfileKey) {
    registration.replace(profileFor(account))
    lastProfileKey = key
  }
}

async function refreshNow(ctx) {
  const current = await loadStore(true)
  await syncCredentials(ctx, current.accounts)
  let active = current.accounts.find((a) => a.id === current.active)
  if (active && active.apiKeyRef) {
    if (Date.now() - modelsFetchedAt > MODELS_TTL_MS) {
      const changed = await refreshModels(active)
      modelsFetchedAt = Date.now()
      if (changed) lastProfileKey = null
    }
    if (store.autoSwitch !== false) {
      const activeQuota = await getQuota(active)
      if (isQuotaExhausted(activeQuota)) {
        for (const candidate of current.accounts) {
          if (candidate.id === active.id || !candidate.apiKeyRef) continue
          const cq = await getQuota(candidate)
          if (hasQuotaRoom(cq)) {
            store.active = candidate.id
            activeId = candidate.id
            active = candidate
            await writeStoreFile(current.accounts, candidate.id)
            break
          }
        }
      }
    }
    registerOrReplace(ctx, active)
  }
  return { accounts: current.accounts, active: store.active, activeAccount: active }
}


function windowOf(quota, seconds) {
  if (!quota || !Array.isArray(quota.windows)) return null
  return quota.windows.find((w) => Number(w.durationSeconds) === seconds) || null
}

function isQuotaExhausted(quota) {
  const w = windowOf(quota, 18000)
  return !!w && Number(w.remainingCredits) <= 0
}

function hasQuotaRoom(quota) {
  const w = windowOf(quota, 18000)
  return !!w && Number(w.remainingCredits) > 0
}

async function loadHistory() {
  if (historyStore) return historyStore
  try {
    const data = JSON.parse(await fs.readFile(HISTORY_FILE, 'utf8'))
    historyStore = { version: 1, samples: Array.isArray(data.samples) ? data.samples : [] }
  } catch {
    historyStore = { version: 1, samples: [] }
  }
  return historyStore
}

function recordHistory(accountId, quota) {
  const now = Date.now()
  if (now - (lastHistoryAt.get(accountId) || 0) < 55000) return Promise.resolve()
  lastHistoryAt.set(accountId, now)
  const five = windowOf(quota, 18000)
  const week = windowOf(quota, 604800)
  if (!five && !week) return Promise.resolve()
  const sample = {
    t: now,
    account: accountId,
    fiveRemaining: five ? Number(five.remainingCredits) : null,
    fiveLimit: five ? Number(five.limitCredits) : null,
    weekRemaining: week ? Number(week.remainingCredits) : null,
    weekLimit: week ? Number(week.limitCredits) : null,
  }
  const run = async () => {
    if (!historyStore) await loadHistory()
    historyStore.samples.push(sample)
    if (historyStore.samples.length > 3000) historyStore.samples.splice(0, historyStore.samples.length - 3000)
    await fs.writeFile(HISTORY_FILE, JSON.stringify(historyStore))
  }
  historyWrite = historyWrite.then(run, run).catch(() => {})
  return historyWrite
}

async function getQuota(account) {
  const cached = quotaCache.get(account.id)
  if (cached && Date.now() - cached.at < QUOTA_TTL_MS) return cached.data
  try {
    const cfg = account._cfg
    if (!cfg?.controlKey) throw new Error('未登录 Vela')
    let workspaceId = account.workspaceId
    if (!workspaceId) {
      const w = await discoverWorkspace(cfg)
      workspaceId = w.workspaceId
      account.workspaceId = workspaceId
    }
    const data = await apiGet(cfg.controlKey, `${VELA_API}/workspaces/${encodeURIComponent(workspaceId)}/billing/preflight`)
    const cp = data?.codingPlan
    const quota = {
      workspaceId,
      tier: cp?.tier ?? null,
      eligible: cp?.eligible ?? null,
      windows: Array.isArray(cp?.windows) ? cp.windows.map((w) => ({
        durationSeconds: w.durationSeconds,
        usedCredits: w.usedCredits,
        limitCredits: w.limitCredits,
        remainingCredits: w.remainingCredits,
        windowStart: w.windowStart,
        resetsAt: w.resetsAt,
        resetMode: w.resetMode,
      })) : [],
      balanceUsd: data?.balanceUsd ?? null,
      generatedAt: data?.generatedAt ?? null,
      funding: data?.funding ?? null,
    }
    quotaCache.set(account.id, { at: Date.now(), data: quota })
    void recordHistory(account.id, quota)
    return quota
  } catch (error) {
    return { error: message(error) }
  }
}

async function payloadOf(accounts, active) {
  const quotas = {}
  await Promise.all(accounts.map(async (a) => { quotas[a.id] = await getQuota(a) }))
  return {
    active,
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name || a.id,
      email: a.email || null,
      workspaceId: a.workspaceId || null,
      workspaceName: a.workspaceName || null,
      workspaces: Array.isArray(a.workspaces) ? a.workspaces : [],
      error: a.error || null,
      quota: quotas[a.id] || null,
    })),
    quota: quotas[active] ?? null,
    autoSwitch: store?.autoSwitch !== false,
    models: models().length,
    logins: pendingLogins(),
  }
}

async function statePayload(ctx) {
  const { accounts, active } = await serial(() => refreshNow(ctx))
  return await payloadOf(accounts, active)
}

async function switchAccount(ctx, id) {
  return await serial(async () => {
    const current = await refreshNow(ctx)
    const target = current.accounts.find((a) => a.id === id)
    if (!target) throw new Error(`account not found: ${id}`)
    if (!target.apiKeyRef) throw new Error(`account not logged in: ${id}`)
    store.active = id
    activeId = id
    await syncCredentials(ctx, current.accounts)
    registerOrReplace(ctx, target)
    await writeStoreFile(current.accounts, id)
    quotaCache.delete(id)
    return await stateInner(ctx)
  })
}

async function stateInner(ctx) {
  const current = store
  return await payloadOf(current?.accounts ?? [], current?.active ?? null)
}


async function writeStoreFile(accounts, active) {
  const raw = { version: 1, active, autoSwitch: store?.autoSwitch !== false, accounts: accounts.map((a) => ({
    id: a.id, home: a.home,
    ...(a.label ? { label: a.label } : {}),
    ...(a.name ? { name: a.name } : {}),
    ...(a.email ? { email: a.email } : {}),
    ...(a.workspaceId ? { workspaceId: a.workspaceId } : {}),
    ...(a.workspaceName ? { workspaceName: a.workspaceName } : {}),
  })) }
  await fs.writeFile(ACCOUNTS_FILE, `${JSON.stringify(raw, null, 2)}\n`, { mode: 0o600 })
}

function publicLogin(session) {
  return { id: session.id, url: session.url || null, code: session.code || null, status: session.status, error: session.error || null, startedAt: session.startedAt }
}

function pendingLogins() {
  return [...loginSessions.values()]
    .filter((s) => s.status === 'starting' || s.status === 'waiting')
    .map(publicLogin)
}

async function startLogin() {
  const existing = [...loginSessions.values()].find((s) => s.status === 'starting' || s.status === 'waiting')
  if (existing) return publicLogin(existing)
  for (const [id, s] of [...loginSessions.entries()]) {
    if (s.status !== 'starting' && s.status !== 'waiting') loginSessions.delete(id)
  }
  const current = await loadStore(false)
  const used = new Set(current.accounts.map((a) => a.id))
  let n = 2
  while (used.has(`acc${n}`) || existsSync(path.join(ACCOUNTS_DIR, `acc${n}`))) n += 1
  const id = `acc${n}`
  const home = path.join(ACCOUNTS_DIR, id)
  await fs.mkdir(home, { recursive: true })
  const child = spawn(VELA_BIN, ['login'], { env: { ...process.env, HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] })
  const session = { id, home, url: null, code: null, status: 'starting', error: null, startedAt: Date.now(), child }
  loginSessions.set(id, session)
  let finish
  const done = new Promise((resolve) => { finish = resolve })
  let settled = false
  const finishOnce = () => { if (!settled) { settled = true; finish() } }
  let buf = ''
  const scan = () => {
    const text = stripVTControlCharacters(buf)
    if (!session.url) {
      const m = /Open this URL to continue:\s*\n?\s*(https?:\/\/\S+)/.exec(text) || /(https:\/\/\S+)/.exec(text)
      if (m) session.url = m[1].trim()
    }
    if (!session.code) {
      const m = /Code:\s*([A-Za-z0-9_-]+)/.exec(text)
      if (m) session.code = m[1]
    }
    if (session.url && session.code && session.status === 'starting') session.status = 'waiting'
    if (session.url) finishOnce()
  }
  child.stdout?.on('data', (d) => { buf += d.toString(); scan() })
  child.stderr?.on('data', (d) => { buf += d.toString(); scan() })
  child.on('error', (error) => { session.status = 'error'; session.error = message(error); finishOnce() })
  child.on('exit', (code, signal) => {
    if (session.status === 'starting' || session.status === 'waiting') {
      if (existsSync(path.join(home, '.amr', 'config.json'))) session.status = 'success'
      else { session.status = 'error'; session.error = `vela login 退出 (${code ?? signal ?? 'unknown'})` }
    }
    finishOnce()
  })
  await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 15000))])
  if (!session.url) {
    if (session.status === 'starting') { session.status = 'error'; session.error = session.error || '登录链接生成超时' }
    try { child.kill('SIGTERM') } catch {}
  }
  if (session.status === 'error') throw new Error(session.error || 'login failed')
  return publicLogin(session)
}

async function cancelLogin(id) {
  const session = loginSessions.get(id)
  if (!session) return { ok: true }
  try { session.child?.kill('SIGTERM') } catch {}
  loginSessions.delete(id)
  try {
    if (!existsSync(path.join(session.home, '.amr', 'config.json'))) await fs.rm(session.home, { recursive: true, force: true })
  } catch {}
  return { ok: true }
}

async function removeAccount(ctx, id) {
  if (id === 'default') throw new Error('默认账号不能移除')
  return await serial(async () => {
    const current = await refreshNow(ctx)
    const target = current.accounts.find((a) => a.id === id)
    if (!target) throw new Error(`account not found: ${id}`)
    const dir = path.join(ACCOUNTS_DIR, id)
    if (target.home !== dir) throw new Error('只支持移除 accounts 目录内的账号')
    if (existsSync(dir)) {
      const trash = path.join(STATE_DIR, 'removed')
      await fs.mkdir(trash, { recursive: true })
      await fs.rename(dir, path.join(trash, `${id}-${Date.now()}`))
    }
    const remaining = current.accounts.filter((a) => a.id !== id)
    let active = store.active
    if (active === id) active = (remaining.find((a) => a._cfg) || remaining[0] || { id: 'default' }).id
    store.accounts = remaining
    store.active = active
    activeId = active
    await writeStoreFile(remaining, active)
    try { if (target.apiKeyRef && target.apiKeyRef !== DEFAULT_REF) await ctx.credentials.unset(target.apiKeyRef) } catch {}
    quotaCache.delete(id)
    const activeAcc = remaining.find((a) => a.id === active)
    if (activeAcc?.apiKeyRef) registerOrReplace(ctx, activeAcc)
    return await stateInner(ctx)
  })
}


async function setWorkspace(ctx, id, workspaceId) {
  return await serial(async () => {
    const current = await refreshNow(ctx)
    const target = current.accounts.find((a) => a.id === id)
    if (!target) throw new Error(`account not found: ${id}`)
    if (!target._cfg?.controlKey) throw new Error('account not logged in')
    let list = await fetchWorkspaceList(target._cfg).catch(() => null)
    if (list) {
      workspaceCache.set(id, { at: Date.now(), list })
      target.workspaces = list
    } else {
      list = target.workspaces || []
    }
    const ws = list.find((w) => w.id === workspaceId)
    if (!ws) throw new Error(`workspace not found: ${workspaceId}`)
    target.workspaceId = ws.id
    target.workspaceName = ws.name
    await writeStoreFile(current.accounts, current.active)
    quotaCache.delete(id)
    return await stateInner(ctx)
  })
}

async function setAutoSwitch(ctx, enabled) {
  return await serial(async () => {
    await loadStore(true)
    store.autoSwitch = enabled
    await writeStoreFile(store.accounts, store.active)
    return await stateInner(ctx)
  })
}

async function renameAccount(ctx, id, name) {
  const label = String(name || '').trim().slice(0, 60)
  if (!label) throw new Error('名字不能为空')
  return await serial(async () => {
    const current = await refreshNow(ctx)
    const target = current.accounts.find((a) => a.id === id)
    if (!target) throw new Error(`account not found: ${id}`)
    target.label = label
    target.name = label
    await writeStoreFile(current.accounts, current.active)
    if (target.id === store.active) registerOrReplace(ctx, target)
    return await stateInner(ctx)
  })
}

async function historyPayload(id) {
  const current = await loadHistory()
  const accountId = id || store?.active || 'default'
  return { accountId, samples: current.samples.filter((s) => s.account === accountId).slice(-400) }
}

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

function isLoopback(req) {
  const addr = req.socket?.remoteAddress || ''
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'
}

function route(ctx, handler) {
  return async (req, res) => {
    if (!isLoopback(req)) return json(res, 403, { error: 'loopback only' })
    try {
      const result = await handler(req, res)
      if (!res.writableEnded) json(res, 200, result ?? { ok: true })
    } catch (error) {
      json(res, 500, { error: message(error) })
    }
  }
}

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/state',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'GET') { json(res, 405, { error: 'method not allowed' }); return undefined }
      return await statePayload(ctx)
    }),
  }))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/switch',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { error: 'method not allowed' }); return undefined }
      const url = new URL(req.url || '/', 'http://localhost')
      const id = url.searchParams.get('id')
      if (!id) { json(res, 400, { error: 'missing id' }); return undefined }
      return await switchAccount(ctx, id)
    }),
  }))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/refresh',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { error: 'method not allowed' }); return undefined }
      quotaCache.clear()
      modelsFetchedAt = 0
      return await statePayload(ctx)
    }),
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/login-start',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { error: 'method not allowed' }); return undefined }
      return await startLogin()
    }),
  }))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/login-cancel',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { error: 'method not allowed' }); return undefined }
      const url = new URL(req.url || '/', 'http://localhost')
      const id = url.searchParams.get('id')
      if (!id) { json(res, 400, { error: 'missing id' }); return undefined }
      return await cancelLogin(id)
    }),
  }))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/remove-account',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { error: 'method not allowed' }); return undefined }
      const url = new URL(req.url || '/', 'http://localhost')
      const id = url.searchParams.get('id')
      if (!id) { json(res, 400, { error: 'missing id' }); return undefined }
      return await removeAccount(ctx, id)
    }),
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/history',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'GET') { json(res, 405, { error: 'method not allowed' }); return undefined }
      const url = new URL(req.url || '/', 'http://localhost')
      return await historyPayload(url.searchParams.get('id') || undefined)
    }),
  }))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/auto-switch',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { error: 'method not allowed' }); return undefined }
      const url = new URL(req.url || '/', 'http://localhost')
      const enabled = url.searchParams.get('enabled') !== '0' && url.searchParams.get('enabled') !== 'false'
      return await setAutoSwitch(ctx, enabled)
    }),
  }))
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/rename-account',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { error: 'method not allowed' }); return undefined }
      const url = new URL(req.url || '/', 'http://localhost')
      const id = url.searchParams.get('id')
      const name = url.searchParams.get('name') || ''
      if (!id) { json(res, 400, { error: 'missing id' }); return undefined }
      return await renameAccount(ctx, id, name)
    }),
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/dsh-connect-open-design/set-workspace',
    handler: route(ctx, async (req, res) => {
      if (req.method !== 'POST') { json(res, 405, { error: 'method not allowed' }); return undefined }
      const url = new URL(req.url || '/', 'http://localhost')
      const id = url.searchParams.get('id')
      const workspaceId = url.searchParams.get('workspaceId')
      if (!id || !workspaceId) { json(res, 400, { error: 'missing id or workspaceId' }); return undefined }
      return await setWorkspace(ctx, id, workspaceId)
    }),
  }))

  serial(() => refreshNow(ctx)).catch((error) => {
    try { ctx.logger.warn('dsh-connect-open-design: initial refresh failed: %s', message(error)) } catch {}
  })
}
