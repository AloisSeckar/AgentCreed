import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import readline from 'node:readline'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { expect, onTestFinished, vi } from 'vitest'
import {
  CREED_AGENT_SETTINGS, CREED_BLOCK_BEGIN, CREED_BLOCK_END, CREED_FILES, CREED_FILES_URL, CREED_SKILLS,
} from '../bin/utils/constants.js'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))

/** Skill frontmatter used by mocked templates */
export const METADATA = '---\nname: creed-dev\ndescription: Template skill\n---'

/**
 * Answers to the agent permission prompt (always asked, even in automatic mode) picking no tool.
 *
 * @param {number} runs - Number of CLI runs the answers have to cover (defaults to 1).
 * @returns {number[][]} Queued empty picks.
 */
export const declineSettings = (runs = 1) => Array.from({ length: runs }, () => [])

/**
 * Answers to the agent permission prompt picking every tool.
 *
 * @param {number} runs - Number of CLI runs the answers have to cover (defaults to 1).
 * @returns {number[][]} Queued picks listing all tool numbers.
 */
export const acceptSettings = (runs = 1) => Array.from({ length: runs }, () => CREED_AGENT_SETTINGS.map((_, index) => index + 1))

/**
 * Translate an answer into the keypresses the clack prompt receives as `[sequence, key]` pairs.
 * Tool picks (arrays of tool numbers) move the cursor, toggle each pick with space and submit with return.
 * Yes/no answers press their first letter, an empty one just submits the default.
 *
 * @param {string|number[]} answer - Yes/no answer as text, or tool numbers to pick.
 * @returns {Array<[string|undefined, object]>} Keypresses in the order they are pressed.
 */
export function answerKeys(answer) {
  if (!Array.isArray(answer)) return /^[yn]/i.test(answer) ? [[answer[0], {}]] : [[undefined, { name: 'return' }]]
  const keys = []
  let cursor = 0
  for (const pick of [...new Set(answer)].sort((a, b) => a - b)) {
    for (let step = cursor; step < pick - 1; step++) keys.push([undefined, { name: 'down' }])
    keys.push([undefined, { name: 'space' }])
    cursor = pick - 1
  }
  keys.push([undefined, { name: 'return' }])
  return keys
}

/** Mocked agent permission templates by file path */
export const SETTINGS_TEMPLATES = {
  '.vscode/settings.json': { 'chat.tools.terminal.autoApprove': { 'git status': true, 'git stash drop': false } },
  '.claude/settings.json': { permissions: { allow: ['Bash(git status)'], ask: ['Bash(git stash drop)'] } },
  '.gemini/settings.json': { tools: { allowed: ['run_shell_command(git status)'], exclude: ['run_shell_command(git stash drop)'] } },
  '.cursor/cli.json': { permissions: { allow: ['Shell(git:status)'], deny: ['Shell(git:stash drop)'] } },
}

/**
 * Wrap text into the AgentCreed managed block markers.
 *
 * @param {string} text - Content of the block.
 * @returns {string} Text surrounded by the begin and end markers.
 */
export const block = text => `${CREED_BLOCK_BEGIN}\n\n${text}\n\n${CREED_BLOCK_END}`

/**
 * Build the template URL of an AgentCreed file.
 *
 * @param {string} file - Path of the file relative to the templates root.
 * @returns {string} Full URL of the template.
 */
export const templateUrl = file => `${CREED_FILES_URL}${file}`

/**
 * Prepare an isolated test environment in a temp directory with mocked network, prompts, stdout and exit.
 *
 * @param {Array<string|number[]>} answers - Queued answers to prompts (yes/no text or tool picks); an unexpected prompt fails the test.
 * @param {string} templateBlock - Managed block put into every mocked template.
 * @returns {Promise<{templates: Map<string, string|Error>, requests: string[], prompts: string[], output: string[], exit: object}>} Mutable templates by URL and the recorded requests, prompts, stdout output and the `process.exit` spy.
 */
export async function setupFixture(answers = [], templateBlock = block('Keep this instruction.')) {
  const cwd = process.cwd()
  const directory = await fs.mkdtemp(path.join(projectRoot, '.agentcreed-test-'))
  process.chdir(directory)
  onTestFinished(async () => {
    vi.restoreAllMocks()
    syncBuiltinESMExports()
    try {
      expect((await fs.readdir(directory)).filter(name => name.startsWith('.agentcreed-'))).toEqual([])
    } finally {
      process.chdir(cwd)
      await fs.rm(directory, { recursive: true, force: true })
    }
  })
  const templates = new Map(CREED_FILES.map(file => [
    templateUrl(file), `${CREED_SKILLS.includes(file) ? METADATA : `# ${file}`}\n\n${templateBlock}\n`,
  ]))
  for (const [file, content] of Object.entries(SETTINGS_TEMPLATES)) templates.set(templateUrl(file), JSON.stringify(content, null, 2))
  const requests = []
  vi.spyOn(https, 'get').mockImplementation((url, callback) => {
    requests.push(url)
    const request = new EventEmitter()
    request.destroy = error => queueMicrotask(() => request.emit('error', error))
    queueMicrotask(() => {
      if (templates.get(url) instanceof Error) {
        request.emit('error', templates.get(url))
        return
      }
      const response = Readable.from([Buffer.from(templates.get(url) ?? '')])
      response.statusCode = templates.has(url) ? 200 : 404
      response.headers = {}
      callback(response)
    })
    return request
  })
  const output = []
  vi.spyOn(process.stdout, 'write').mockImplementation(message => {
    output.push(String(message))
    return true
  })
  const prompts = []
  vi.spyOn(readline, 'createInterface').mockImplementation(({ input }) => {
    const terminal = new EventEmitter()
    terminal.close = () => {}
    terminal.prompt = () => {
      const frameStart = output.length
      expect(answers.length, 'Unexpected prompt').toBeGreaterThan(0)
      const answer = answers.shift()
      setImmediate(() => {
        prompts.push(output.slice(frameStart).join(''))
        for (const [sequence, key] of answerKeys(answer)) input.emit('keypress', sequence, key)
      })
    }
    return terminal
  })
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => {})
  return { templates, requests, prompts, output, exit }
}

/**
 * Create a directory outside of the test working directory and link `link` to it with a junction (symlink on POSIX).
 *
 * @param {string} link - Path of the link relative to the working directory.
 * @returns {Promise<{outside: string}|null>} The outside directory, or null when the platform refuses to create the link.
 */
export async function linkOutside(link) {
  const outside = await fs.mkdtemp(path.join(projectRoot, '.agentcreed-outside-'))
  onTestFinished(() => fs.rm(outside, { recursive: true, force: true }))
  try {
    await fs.symlink(outside, link, 'junction')
  } catch (error) {
    if (error.code === 'EPERM') return null
    throw error
  }
  return { outside }
}