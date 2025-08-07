const { plugin, logger, pluginPath, resourcesPath } = require("@eniac/flexdesigner")
const { createCanvas } = require('@napi-rs/canvas');

const CELL_SIZE = 5
const CANVAS_WIDTH = 2170
const CANVAS_HEIGHT = 60
const COLS = Math.floor(CANVAS_WIDTH / CELL_SIZE)
const ROWS = Math.floor(CANVAS_HEIGHT / CELL_SIZE)

const aliveKeys = {}

// Default settings for each device
const defaultSettings = {
    cellSize: 5,
    aliveProbability: 0.3,
    refreshInterval: 500,
    cellColor: '#FFFFFF'
}
const deviceSettings = {}

// Game state: 2D array storing cell states (true = alive, false = dead)
let gameState = {}
// Record last touch position for each device to prevent duplicate toggles
let lastTouchPos = {}

// Initialize game state for each device
function initGameState(serialNumber) {
    const settings = deviceSettings[serialNumber] || defaultSettings
    const { rows, cols, aliveProbability } = settings

    gameState[serialNumber] = []
    for (let i = 0; i < rows; i++) {
        gameState[serialNumber][i] = []
        for (let j = 0; j < cols; j++) {
            // Generate cells randomly based on aliveProbability
            gameState[serialNumber][i][j] = Math.random() < aliveProbability
        }
    }
    logger.info(`Initialized random game state for device ${serialNumber} with ${rows}x${cols} cells (aliveProb=${aliveProbability})`)
}

// Count alive neighbors for specified position
function countAliveNeighbors(serialNumber, row, col) {
    const grid = gameState[serialNumber]
    const { rows, cols } = deviceSettings[serialNumber] || defaultSettings
    let count = 0
    for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
            if (i === 0 && j === 0) continue // Skip self
            
            const newRow = row + i
            const newCol = col + j
            
            // Boundary check
            if (newRow >= 0 && newRow < rows && newCol >= 0 && newCol < cols) {
                if (grid[newRow][newCol]) {
                    count++
                }
            }
        }
    }
    return count
}

// Update game state according to Conway's Game of Life rules
function updateGameState(serialNumber) {
    const currentState = gameState[serialNumber]
    const { rows, cols } = deviceSettings[serialNumber] || defaultSettings
    const newState = []

    for (let i = 0; i < rows; i++) {
        newState[i] = []
        for (let j = 0; j < cols; j++) {
            const aliveNeighbors = countAliveNeighbors(serialNumber, i, j)
            const isCurrentlyAlive = currentState[i][j]

            if (isCurrentlyAlive) {
                // Rules for living cells
                newState[i][j] = aliveNeighbors === 2 || aliveNeighbors === 3
            } else {
                // Rules for dead cells
                newState[i][j] = aliveNeighbors === 3
            }
        }
    }
    gameState[serialNumber] = newState
}

// Draw game state on Canvas
function drawGameState(canvas, serialNumber) {
    const ctx = canvas.getContext('2d')
    const settings = deviceSettings[serialNumber] || defaultSettings
    const { rows, cols, cellSize, cellColor } = settings

    // Clear canvas
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

    // Set cell color
    ctx.fillStyle = cellColor

    const currentState = gameState[serialNumber]
    if (currentState) {
        for (let i = 0; i < rows; i++) {
            for (let j = 0; j < cols; j++) {
                if (currentState[i][j]) {
                    ctx.fillRect(j * cellSize, i * cellSize, cellSize, cellSize)
                }
            }
        }
    }
}

const lifeGameCanvas = createCanvas(CANVAS_WIDTH, CANVAS_HEIGHT);
const GLOBAL_TICK = 100 // Global check interval 100ms

// Main game loop
setInterval(async () => {
    if (Object.keys(aliveKeys).length === 0) {
        return
    }

    const now = Date.now()

    for (let serialNumber in aliveKeys) {
        const settings = deviceSettings[serialNumber] || defaultSettings

        // Ensure game state is initialized
        if (!gameState[serialNumber]) {
            initGameState(serialNumber)
            settings.lastUpdate = 0
        }

        // Control refresh frequency based on refreshInterval
        if (now - (settings.lastUpdate || 0) < settings.refreshInterval) {
            continue
        }
        settings.lastUpdate = now

        // Update game state
        updateGameState(serialNumber)

        // Draw to Canvas
        drawGameState(lifeGameCanvas, serialNumber)

        // Get image data
        const dataUrl = lifeGameCanvas.toDataURL('image/png')

        // Send to device
        const key = aliveKeys[serialNumber]
        if (!key) continue
        try {
            await plugin.directDraw(serialNumber, key, dataUrl)
        } catch (error) {
            logger.error(`draw on device ${serialNumber} error:`, error)
        }
    }
}, GLOBAL_TICK)

/**
 * Called when device status changes
 * @param {object} devices device status data
 * [
 *  {
 *    serialNumber: '',
 *    deviceData: {
 *       platform: '',
 *       profileVersion: '',
 *       firmwareVersion: '',
 *       deviceName: '',
 *       displayName: ''
 *    }
 *  }
 * ]
 */
plugin.on('device.status', (devices) => {
    logger.info('Device status changed:', devices)
    for (let device of devices) {
        if (device.status === 'disconnected') {
            delete aliveKeys[device.serialNumber]
            // Clean up game state for this device, regenerate next time
            delete gameState[device.serialNumber]
            delete deviceSettings[device.serialNumber]
            delete lastTouchPos[device.serialNumber]
            logger.info(`Cleaned up game state for disconnected device ${device.serialNumber}`)
        }
    }
})

/**
 * Called when a plugin key is loaded
 * @param {Object} payload alive key data
 * {
 *  serialNumber: '',
 *  keys: []
 * }
 */
plugin.on('plugin.alive', (payload) => {
    logger.info('Plugin alive:', payload)
    let hasLifeGame = false
    for (let key of payload.keys) {
      if (key.cid === 'com.eniac.lifegame.lifegame') {
        aliveKeys[payload.serialNumber] = key
        hasLifeGame = true

        // Read settings from key.data
        const data = key.data || {}
        const settings = {
            cellSize: data.cellSize ?? defaultSettings.cellSize,
            aliveProbability: data.aliveProbability ?? defaultSettings.aliveProbability,
            refreshInterval: data.refreshInterval ?? defaultSettings.refreshInterval,
            cellColor: data.cellColor ?? defaultSettings.cellColor
        }
        settings.cols = Math.floor(CANVAS_WIDTH / settings.cellSize)
        settings.rows = Math.floor(CANVAS_HEIGHT / settings.cellSize)
        deviceSettings[payload.serialNumber] = settings

        // Initialize game state for this device
        initGameState(payload.serialNumber)
      }
    }
    if (!hasLifeGame) {
        delete aliveKeys[payload.serialNumber]
        // Delete game state when key is not alive, regenerate next time
        delete gameState[payload.serialNumber]
        delete deviceSettings[payload.serialNumber]
        delete lastTouchPos[payload.serialNumber]
        logger.info(`Cleaned up game state for non-alive key on device ${payload.serialNumber}`)
    }
})

/**
 * Called when a device touch event is received
 * @param {Object} payload device touch data
 * {
 *  serialNumber: '',
 *  x: 0,
 *  y: 0,
 *  state: 'up' | 'pressing' | 'down' | 'end'
 * }
 */
plugin.on('device.touch', (payload) => {
    // Only handle press and continuous press events, ignore release events
    if (payload.state !== 'down' && payload.state !== 'pressing') {
        // If it's a release event, clear last touch position record
        if (payload.state === 'up') {
            delete lastTouchPos[payload.serialNumber]
        }
        return
    }
    
    // Check if this device has life game key
    if (!aliveKeys[payload.serialNumber]) {
        return
    }

    payload.x = 2170 - payload.x;
    
    // Ensure game state is initialized
    if (!gameState[payload.serialNumber]) {
        initGameState(payload.serialNumber)
    }
    
    // Convert touch coordinates to cell coordinates
    const settings = deviceSettings[payload.serialNumber] || defaultSettings
    const { cellSize, rows, cols } = settings
    const col = Math.floor(payload.x / cellSize)
    const row = Math.floor(payload.y / cellSize)
    
    // Boundary check
    if (row >= 0 && row < rows && col >= 0 && col < cols) {
        const posKey = `${row}_${col}`
        const lastPos = lastTouchPos[payload.serialNumber]
        
        // Only toggle state on new touch position or down event
        if (payload.state === 'down' || lastPos !== posKey) {
            // Toggle cell state (alive->dead, dead->alive)
            gameState[payload.serialNumber][row][col] = !gameState[payload.serialNumber][row][col]
            lastTouchPos[payload.serialNumber] = posKey
            logger.info(`Toggled cell at (${row}, ${col}) to ${gameState[payload.serialNumber][row][col]} (state: ${payload.state})`)
        }
    }
})

// Connect to flexdesigner and start the plugin
plugin.start()
