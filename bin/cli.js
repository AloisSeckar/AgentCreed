#!/usr/bin/env node

/**
 * CLI tool to make necessary adjustments in target project folder.
 */

import { getPackageManager, showMessage, showError, showWarning } from 'elrh-cosca'
import { CREED_VERSION } from './utils/constants.js'

// get parameters passed by user
const args = process.argv.slice(2); // semicolon required

// execute actions based on first param
// additional params might be passed into the called functions
(async () => {
  let status = 0
  const autoRun = args[1] === 'true'
  try {
    showMessage({ message: '========================================', color: 'yellow' })
    showMessage({ message: `AGENT CREED CLI v${CREED_VERSION}`, color: 'green' })

    switch (args[0]) {
      case 'update':
        showWarning('WARNING: Deprecated for removal\nUse `setup` for both setup and update functionality.')
        // falls through
      case 'setup':
        await (await import('./setup.js')).creedSetup(autoRun)
        break
      default:
        showError(`[agentcreed] Usage: \`${getPackageManager()} agentcreed setup|update [true|false]\``)
        status = 1
    }
    
    showMessage({ message: `AGENT CREED CLI v${CREED_VERSION} FINISHED`, color: 'green' })
    showMessage({ message: '========================================', color: 'yellow' })
  } catch (error) {
    showError(`[agentcreed] CLI failed: ${error.message}`)
    showError(error.stack)
    status = 1
  }
  process.exit(status)
})()
