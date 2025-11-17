const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

class IntegratedTaskManager {
  constructor(port = 3001, workingDir = process.cwd()) {
    this.port = port;
    this.workingDir = workingDir;
    this.server = null;
    this.tasks = [];
    this.agents = [];
    this.chatMessages = [];
    this.agentProcesses = new Map(); // Map of agentId -> child process
    this.taskIdCounter = 1;
    this.chatIdCounter = 1;
    this.autospawn = false;
  }

  async start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => this.handleRequest(req, res));

      this.server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          reject(new Error(`Port ${this.port} is already in use`));
        } else {
          reject(err);
        }
      });

      this.server.listen(this.port, () => {
        resolve({ port: this.port, pid: process.pid });
      });
    });
  }

  async stop() {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          resolve({ message: 'Server stopped' });
        });
      } else {
        resolve({ message: 'Server was not running' });
      }
    });
  }

  async handleRequest(req, res) {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const pathname = url.pathname;

    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    // Serve dashboard at root
    if (pathname === '/' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(this.getDashboardHTML());
      return;
    }

    // Ignore favicon requests
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    // Handle API routes
    try {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        const data = body ? JSON.parse(body) : {};
        const response = await this.route(pathname, req.method, data, url.searchParams);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(response));
      });
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
  }

  async route(pathname, method, data, params) {
    // Tasks
    if (pathname === '/api/tasks' && method === 'GET') {
      const status = params.get('status');
      return status ? this.tasks.filter(t => t.status === status) : this.tasks;
    }

    if (pathname.startsWith('/api/tasks/') && method === 'GET') {
      const taskId = parseInt(pathname.split('/')[3]);
      return this.tasks.find(t => t.id === taskId) || { error: 'Task not found' };
    }

    if (pathname === '/api/tasks/claim' && method === 'POST') {
      return this.claimTask(data.agentId);
    }

    if (pathname.match(/\/api\/tasks\/\d+\/complete/) && method === 'POST') {
      const taskId = parseInt(pathname.split('/')[3]);
      return this.completeTask(taskId, data.notes);
    }

    if (pathname.match(/\/api\/tasks\/\d+\/release/) && method === 'POST') {
      const taskId = parseInt(pathname.split('/')[3]);
      return this.releaseTask(taskId);
    }

    // Agents
    if (pathname === '/api/agents' && method === 'GET') {
      return this.agents;
    }

    if (pathname === '/api/agents/register' && method === 'POST') {
      return this.registerAgent(data.agentId, data.capabilities);
    }

    if (pathname === '/api/agents/heartbeat' && method === 'POST') {
      return this.agentHeartbeat(data.agentId);
    }

    if (pathname === '/api/agents/spawn' && method === 'POST') {
      return this.spawnAgent();
    }

    if (pathname === '/api/agents/autospawn/toggle' && method === 'POST') {
      this.autospawn = !this.autospawn;
      return { autospawn: this.autospawn };
    }

    if (pathname === '/api/agents/remove' && method === 'POST') {
      return this.removeAgent(data.agentId);
    }

    // Plans
    if (pathname === '/api/load-plan' && method === 'POST') {
      return this.loadPlan(data.planPath);
    }

    // Stats
    if (pathname === '/api/stats' && method === 'GET') {
      return this.getStats();
    }

    // Chat
    if (pathname === '/api/chat/messages' && method === 'GET') {
      return this.getChatMessages();
    }

    if (pathname === '/api/chat/send' && method === 'POST') {
      return this.sendChatMessage(data.agentId, data.message);
    }

    throw new Error(`Route not found: ${method} ${pathname}`);
  }

  loadPlan(planPath) {
    if (!fs.existsSync(planPath)) {
      throw new Error(`Plan file not found: ${planPath}`);
    }

    const content = fs.readFileSync(planPath, 'utf-8');
    const lines = content.split('\n');

    let currentPhase = null;
    let tasksCreated = 0;
    const newTasks = [];

    for (const line of lines) {
      // Check for phase headers
      if (line.startsWith('## ')) {
        currentPhase = line.replace('## ', '').trim();
        continue;
      }

      // Check for task items
      const taskMatch = line.match(/^- \[[ x]\] (.+)$/);
      if (taskMatch) {
        const description = taskMatch[1].trim();
        const task = {
          id: this.taskIdCounter++,
          description,
          phase: currentPhase,
          status: 'available',
          assignedTo: null,
          dependencies: [],
          createdAt: new Date().toISOString(),
          startedAt: null,
          completedAt: null,
          notes: []
        };
        newTasks.push(task);
        tasksCreated++;
      }
    }

    this.tasks.push(...newTasks);
    return { tasksCreated, tasks: newTasks };
  }

  claimTask(agentId) {
    const availableTask = this.tasks.find(t =>
      t.status === 'available' &&
      t.dependencies.every(depId => {
        const dep = this.tasks.find(dt => dt.id === depId);
        return dep && dep.status === 'completed';
      })
    );

    if (!availableTask) {
      return { task: null, message: 'No available tasks' };
    }

    availableTask.status = 'in_progress';
    availableTask.assignedTo = agentId;
    availableTask.startedAt = new Date().toISOString();

    return { task: availableTask };
  }

  completeTask(taskId, notes = '') {
    const task = this.tasks.find(t => t.id === taskId);
    if (!task) {
      throw new Error(`Task ${taskId} not found`);
    }

    task.status = 'completed';
    task.completedAt = new Date().toISOString();
    if (notes) {
      task.notes.push({ timestamp: new Date().toISOString(), text: notes });
    }

    return { task, message: 'Task completed' };
  }

  releaseTask(taskId) {
    const task = this.tasks.find(t => t.id === taskId);
    if (!task) {
      throw new Error(`Task ${taskId} not found`);
    }

    task.status = 'available';
    task.assignedTo = null;

    return { task, message: 'Task released' };
  }

  registerAgent(agentId, capabilities = {}) {
    const existing = this.agents.find(a => a.id === agentId);
    if (existing) {
      existing.lastHeartbeat = new Date().toISOString();
      return { agent: existing, registered: false };
    }

    const agent = {
      id: agentId,
      capabilities,
      status: 'idle',
      currentTask: null,
      registeredAt: new Date().toISOString(),
      lastHeartbeat: new Date().toISOString()
    };

    this.agents.push(agent);
    return { agent, registered: true };
  }

  agentHeartbeat(agentId) {
    const agent = this.agents.find(a => a.id === agentId);
    if (agent) {
      agent.lastHeartbeat = new Date().toISOString();
    }
    return { success: true };
  }

  spawnAgent() {
    const agentId = `agent-${Date.now()}`;
    this.registerAgent(agentId, { type: 'autonomous' });

    // Get recent chat context
    const recentChat = this.chatMessages.slice(-10).map(m =>
      `[${m.agentId}]: ${m.message}`
    ).join('\n');

    // Build prompt for the agent
    const prompt = `You are an autonomous task execution agent working in a multi-agent task management system.

Working Directory: ${this.workingDir}
Agent ID: ${agentId}
Task Manager API: http://localhost:${this.port}

Your responsibilities:
1. Claim an available task from the task manager API (use curl or fetch)
2. Read recent chatroom messages for context from other agents
3. Execute the task in the current working directory
4. Post important findings/context to the chatroom for other agents
5. Mark the task as complete with notes

Recent chatroom context:
${recentChat || 'No recent messages'}

API Usage:
- Claim task: POST http://localhost:${this.port}/api/tasks/claim with body {"agentId": "${agentId}"}
- Complete task: POST http://localhost:${this.port}/api/tasks/:id/complete with body {"notes": "your notes"}
- Send chat: POST http://localhost:${this.port}/api/chat/send with body {"agentId": "${agentId}", "message": "your message"}
- Get chat: GET http://localhost:${this.port}/api/chat/messages

Execute the task autonomously and report back. If there are no available tasks, exit gracefully.`;

    // Spawn Claude CLI subprocess using echo to pipe the prompt
    const claudeProcess = spawn('bash', [
      '-c',
      `echo "${prompt.replace(/"/g, '\\"')}" | claude --dangerously-skip-permissions`
    ], {
      cwd: this.workingDir,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    this.agentProcesses.set(agentId, claudeProcess);

    // Capture output
    let output = '';
    claudeProcess.stdout.on('data', (data) => {
      output += data.toString();
    });

    claudeProcess.stderr.on('data', (data) => {
      console.error(`Agent ${agentId} error:`, data.toString());
    });

    claudeProcess.on('close', (code) => {
      console.log(`Agent ${agentId} exited with code ${code}`);
      this.agentProcesses.delete(agentId);

      // Update agent status
      const agent = this.agents.find(a => a.id === agentId);
      if (agent) {
        agent.status = 'completed';
        agent.exitCode = code;
        agent.output = output;
      }

      // Post completion to chat
      this.sendChatMessage(agentId, `Agent completed with exit code ${code}`);
    });

    return {
      agentId,
      message: 'Agent spawned successfully',
      pid: claudeProcess.pid
    };
  }

  removeAgent(agentId) {
    const index = this.agents.findIndex(a => a.id === agentId);
    if (index !== -1) {
      this.agents.splice(index, 1);
      return { message: 'Agent removed', agentId };
    }
    throw new Error(`Agent ${agentId} not found`);
  }

  getChatMessages() {
    return this.chatMessages;
  }

  sendChatMessage(agentId, message) {
    const chatMessage = {
      id: this.chatIdCounter++,
      agentId: agentId || 'system',
      message,
      timestamp: new Date().toISOString()
    };

    this.chatMessages.push(chatMessage);

    // Keep only last 100 messages to prevent memory bloat
    if (this.chatMessages.length > 100) {
      this.chatMessages = this.chatMessages.slice(-100);
    }

    return chatMessage;
  }

  getStats() {
    const totalTasks = this.tasks.length;
    const availableTasks = this.tasks.filter(t => t.status === 'available').length;
    const inProgressTasks = this.tasks.filter(t => t.status === 'in_progress').length;
    const completedTasks = this.tasks.filter(t => t.status === 'completed').length;
    const blockedTasks = this.tasks.filter(t => t.status === 'blocked').length;

    const totalAgents = this.agents.length;
    const activeAgents = this.agents.filter(a => a.status !== 'idle').length;

    return {
      tasks: {
        total: totalTasks,
        available: availableTasks,
        in_progress: inProgressTasks,
        completed: completedTasks,
        blocked: blockedTasks
      },
      agents: {
        total: totalAgents,
        active: activeAgents,
        idle: totalAgents - activeAgents
      },
      chat: {
        totalMessages: this.chatMessages.length
      },
      autospawn: this.autospawn
    };
  }

  getDashboardHTML() {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Task Manager Dashboard</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: #333;
      min-height: 100vh;
      padding: 20px;
    }

    .container {
      max-width: 1600px;
      margin: 0 auto;
    }

    .main-grid {
      display: grid;
      grid-template-columns: 1fr 400px;
      gap: 20px;
    }

    .left-column {
      min-width: 0;
    }

    .right-column {
      position: sticky;
      top: 20px;
      height: fit-content;
    }

    header {
      text-align: center;
      color: white;
      margin-bottom: 30px;
    }

    h1 {
      font-size: 2.5em;
      margin-bottom: 10px;
      text-shadow: 2px 2px 4px rgba(0,0,0,0.2);
    }

    .subtitle {
      font-size: 1.1em;
      opacity: 0.9;
    }

    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
      gap: 20px;
      margin-bottom: 30px;
    }

    .stat-card {
      background: white;
      border-radius: 12px;
      padding: 25px;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
      transition: transform 0.2s;
    }

    .stat-card:hover {
      transform: translateY(-5px);
      box-shadow: 0 8px 12px rgba(0,0,0,0.15);
    }

    .stat-label {
      font-size: 0.9em;
      color: #666;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-bottom: 10px;
    }

    .stat-value {
      font-size: 3em;
      font-weight: bold;
      color: #667eea;
    }

    .stat-sublabel {
      font-size: 0.85em;
      color: #999;
      margin-top: 5px;
    }

    .task-section {
      background: white;
      border-radius: 12px;
      padding: 25px;
      margin-bottom: 20px;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
    }

    .section-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 20px;
      padding-bottom: 15px;
      border-bottom: 2px solid #f0f0f0;
    }

    .section-title {
      font-size: 1.5em;
      font-weight: 600;
      color: #333;
    }

    .badge {
      background: #667eea;
      color: white;
      padding: 5px 15px;
      border-radius: 20px;
      font-size: 0.9em;
      font-weight: 600;
    }

    .task-grid {
      display: grid;
      gap: 15px;
    }

    .task-item {
      background: #f8f9fa;
      border-left: 4px solid #667eea;
      padding: 15px 20px;
      border-radius: 8px;
      transition: all 0.2s;
    }

    .task-item:hover {
      background: #f0f1f3;
      transform: translateX(5px);
    }

    .task-item.in-progress {
      border-left-color: #ffc107;
      background: #fff8e1;
    }

    .task-item.completed {
      border-left-color: #4caf50;
      background: #e8f5e9;
      opacity: 0.8;
    }

    .task-item.blocked {
      border-left-color: #f44336;
      background: #ffebee;
    }

    .task-header {
      display: flex;
      justify-content: space-between;
      align-items: start;
      margin-bottom: 10px;
    }

    .task-id {
      font-size: 0.85em;
      color: #666;
      font-weight: 600;
    }

    .task-status {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 12px;
      font-size: 0.75em;
      font-weight: 600;
      text-transform: uppercase;
    }

    .task-status.available { background: #e3f2fd; color: #1976d2; }
    .task-status.in-progress { background: #fff3e0; color: #f57c00; }
    .task-status.completed { background: #e8f5e9; color: #388e3c; }
    .task-status.blocked { background: #ffebee; color: #d32f2f; }

    .task-description {
      font-size: 1.1em;
      color: #333;
      margin-bottom: 8px;
      line-height: 1.4;
    }

    .task-meta {
      font-size: 0.85em;
      color: #999;
      display: flex;
      gap: 15px;
      flex-wrap: wrap;
    }

    .task-phase {
      color: #667eea;
      font-weight: 600;
    }

    .empty-state {
      text-align: center;
      padding: 40px;
      color: #999;
      font-style: italic;
    }

    .refresh-indicator {
      position: fixed;
      top: 20px;
      right: 20px;
      background: white;
      padding: 10px 20px;
      border-radius: 20px;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
      font-size: 0.9em;
      color: #666;
    }

    .refresh-indicator.updating {
      background: #4caf50;
      color: white;
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.5; }
    }

    .pulse {
      animation: pulse 1.5s ease-in-out infinite;
    }

    .progress-bar {
      height: 8px;
      background: #e0e0e0;
      border-radius: 4px;
      overflow: hidden;
      margin-top: 10px;
    }

    .progress-fill {
      height: 100%;
      background: linear-gradient(90deg, #667eea, #764ba2);
      transition: width 0.5s ease;
    }

    .chat-section {
      background: white;
      border-radius: 12px;
      padding: 20px;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
      margin-bottom: 20px;
      display: flex;
      flex-direction: column;
      max-height: 500px;
    }

    .chat-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 15px;
      padding-bottom: 15px;
      border-bottom: 2px solid #f0f0f0;
    }

    .chat-messages {
      flex: 1;
      overflow-y: auto;
      margin-bottom: 15px;
      min-height: 200px;
      max-height: 300px;
    }

    .chat-message {
      padding: 10px;
      margin-bottom: 8px;
      border-radius: 8px;
      background: #f8f9fa;
      border-left: 3px solid #667eea;
    }

    .chat-message.system {
      border-left-color: #999;
      background: #f0f0f0;
    }

    .chat-sender {
      font-weight: 600;
      color: #667eea;
      font-size: 0.85em;
      margin-bottom: 4px;
    }

    .chat-text {
      color: #333;
      font-size: 0.9em;
      line-height: 1.4;
    }

    .chat-time {
      font-size: 0.75em;
      color: #999;
      margin-top: 4px;
    }

    .chat-input-container {
      display: flex;
      gap: 10px;
    }

    .chat-input {
      flex: 1;
      padding: 10px;
      border: 1px solid #ddd;
      border-radius: 8px;
      font-size: 0.9em;
      font-family: inherit;
    }

    .chat-input:focus {
      outline: none;
      border-color: #667eea;
    }

    .btn {
      padding: 10px 20px;
      border: none;
      border-radius: 8px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s;
      font-size: 0.9em;
    }

    .btn-primary {
      background: #667eea;
      color: white;
    }

    .btn-primary:hover {
      background: #5568d3;
      transform: translateY(-2px);
      box-shadow: 0 4px 8px rgba(0,0,0,0.2);
    }

    .btn-success {
      background: #4caf50;
      color: white;
    }

    .btn-success:hover {
      background: #45a049;
      transform: translateY(-2px);
      box-shadow: 0 4px 8px rgba(0,0,0,0.2);
    }

    .control-section {
      background: white;
      border-radius: 12px;
      padding: 20px;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
      margin-bottom: 20px;
    }

    .control-section h3 {
      margin-bottom: 15px;
      color: #333;
    }

    .spawn-agent-btn {
      width: 100%;
      padding: 15px;
      font-size: 1em;
    }

    @media (max-width: 1200px) {
      .main-grid {
        grid-template-columns: 1fr;
      }

      .right-column {
        position: static;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>📋 Task Manager Dashboard</h1>
      <p class="subtitle">Real-time task and agent monitoring</p>
    </header>

    <div class="refresh-indicator" id="refreshIndicator">Auto-refresh enabled</div>

    <div class="stats-grid" id="statsGrid">
      <!-- Stats will be populated here -->
    </div>

    <div class="main-grid">
      <div class="left-column">
        <div class="task-section">
          <div class="section-header">
            <h2 class="section-title">📝 Available Tasks</h2>
            <span class="badge" id="availableBadge">0</span>
          </div>
          <div class="task-grid" id="availableTasks">
            <div class="empty-state">No available tasks</div>
          </div>
        </div>

        <div class="task-section">
          <div class="section-header">
            <h2 class="section-title">⚡ In Progress</h2>
            <span class="badge" id="inProgressBadge">0</span>
          </div>
          <div class="task-grid" id="inProgressTasks">
            <div class="empty-state">No tasks in progress</div>
          </div>
        </div>

        <div class="task-section">
          <div class="section-header">
            <h2 class="section-title">✅ Completed</h2>
            <span class="badge" id="completedBadge">0</span>
          </div>
          <div class="task-grid" id="completedTasks">
            <div class="empty-state">No completed tasks</div>
          </div>
        </div>

        <div class="task-section">
          <div class="section-header">
            <h2 class="section-title">🚫 Blocked</h2>
            <span class="badge" id="blockedBadge">0</span>
          </div>
          <div class="task-grid" id="blockedTasks">
            <div class="empty-state">No blocked tasks</div>
          </div>
        </div>
      </div>

      <div class="right-column">
        <div class="control-section">
          <h3>🤖 Agent Controls</h3>
          <button class="btn btn-success spawn-agent-btn" onclick="spawnAgent()">
            Spawn New Agent
          </button>
        </div>

        <div class="chat-section">
          <div class="chat-header">
            <h3 style="margin: 0;">💬 Agent Chatroom</h3>
            <span class="badge" id="chatBadge">0</span>
          </div>
          <div class="chat-messages" id="chatMessages">
            <div class="empty-state">No messages yet</div>
          </div>
          <div class="chat-input-container">
            <input
              type="text"
              class="chat-input"
              id="chatInput"
              placeholder="Send a message..."
              onkeypress="if(event.key==='Enter') sendMessage()"
            />
            <button class="btn btn-primary" onclick="sendMessage()">Send</button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <script>
    async function fetchData() {
      try {
        const [stats, tasks, chatMessages] = await Promise.all([
          fetch('/api/stats').then(r => r.json()),
          fetch('/api/tasks').then(r => r.json()),
          fetch('/api/chat/messages').then(r => r.json())
        ]);

        updateStats(stats);
        updateTasks(tasks);
        updateChat(chatMessages);

        document.getElementById('refreshIndicator').classList.add('updating');
        setTimeout(() => {
          document.getElementById('refreshIndicator').classList.remove('updating');
        }, 300);
      } catch (err) {
        console.error('Failed to fetch data:', err);
      }
    }

    async function spawnAgent() {
      try {
        const response = await fetch('/api/agents/spawn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' }
        });
        const result = await response.json();
        console.log('Agent spawned:', result);
        await fetchData();
      } catch (err) {
        console.error('Failed to spawn agent:', err);
        alert('Failed to spawn agent: ' + err.message);
      }
    }

    async function sendMessage() {
      const input = document.getElementById('chatInput');
      const message = input.value.trim();
      if (!message) return;

      try {
        await fetch('/api/chat/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agentId: 'user',
            message: message
          })
        });
        input.value = '';
        await fetchData();
      } catch (err) {
        console.error('Failed to send message:', err);
      }
    }

    function updateChat(messages) {
      const chatContainer = document.getElementById('chatMessages');
      const chatBadge = document.getElementById('chatBadge');

      chatBadge.textContent = messages.length;

      if (messages.length === 0) {
        chatContainer.innerHTML = '<div class="empty-state">No messages yet</div>';
        return;
      }

      const chatHTML = messages.map(msg => {
        const isSystem = msg.agentId === 'system' || msg.agentId === 'user';
        const time = new Date(msg.timestamp).toLocaleTimeString();
        return \`
          <div class="chat-message \${isSystem ? 'system' : ''}">
            <div class="chat-sender">\${msg.agentId}</div>
            <div class="chat-text">\${escapeHtml(msg.message)}</div>
            <div class="chat-time">\${time}</div>
          </div>
        \`;
      }).join('');

      chatContainer.innerHTML = chatHTML;
      chatContainer.scrollTop = chatContainer.scrollHeight;
    }

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    function updateStats(stats) {
      const completionRate = stats.tasks.total > 0
        ? Math.round((stats.tasks.completed / stats.tasks.total) * 100)
        : 0;

      const statsHTML = \`
        <div class="stat-card">
          <div class="stat-label">Total Tasks</div>
          <div class="stat-value">\${stats.tasks.total}</div>
          <div class="progress-bar">
            <div class="progress-fill" style="width: \${completionRate}%"></div>
          </div>
          <div class="stat-sublabel">\${completionRate}% Complete</div>
        </div>

        <div class="stat-card">
          <div class="stat-label">Available</div>
          <div class="stat-value">\${stats.tasks.available}</div>
          <div class="stat-sublabel">Ready to work</div>
        </div>

        <div class="stat-card">
          <div class="stat-label">In Progress</div>
          <div class="stat-value">\${stats.tasks.in_progress}</div>
          <div class="stat-sublabel">Currently active</div>
        </div>

        <div class="stat-card">
          <div class="stat-label">Completed</div>
          <div class="stat-value">\${stats.tasks.completed}</div>
          <div class="stat-sublabel">Finished tasks</div>
        </div>

        <div class="stat-card">
          <div class="stat-label">Agents</div>
          <div class="stat-value">\${stats.agents.total}</div>
          <div class="stat-sublabel">\${stats.agents.active} active</div>
        </div>
      \`;

      document.getElementById('statsGrid').innerHTML = statsHTML;
    }

    function formatDate(dateStr) {
      if (!dateStr) return 'N/A';
      const date = new Date(dateStr);
      return date.toLocaleString();
    }

    function renderTask(task) {
      const assignedTo = task.assignedTo || 'unassigned';
      return \`
        <div class="task-item \${task.status}">
          <div class="task-header">
            <span class="task-id">Task #\${task.id}</span>
            <span class="task-status \${task.status}">\${task.status.replace('_', ' ')}</span>
          </div>
          <div class="task-description">\${task.description}</div>
          <div class="task-meta">
            \${task.phase ? \`<span class="task-phase">\${task.phase}</span>\` : ''}
            <span>Assigned: \${assignedTo}</span>
            \${task.startedAt ? \`<span>Started: \${formatDate(task.startedAt)}</span>\` : ''}
            \${task.completedAt ? \`<span>Completed: \${formatDate(task.completedAt)}</span>\` : ''}
          </div>
        </div>
      \`;
    }

    function updateTasks(tasks) {
      const available = tasks.filter(t => t.status === 'available');
      const inProgress = tasks.filter(t => t.status === 'in_progress');
      const completed = tasks.filter(t => t.status === 'completed');
      const blocked = tasks.filter(t => t.status === 'blocked');

      document.getElementById('availableBadge').textContent = available.length;
      document.getElementById('inProgressBadge').textContent = inProgress.length;
      document.getElementById('completedBadge').textContent = completed.length;
      document.getElementById('blockedBadge').textContent = blocked.length;

      document.getElementById('availableTasks').innerHTML = available.length
        ? available.map(renderTask).join('')
        : '<div class="empty-state">No available tasks</div>';

      document.getElementById('inProgressTasks').innerHTML = inProgress.length
        ? inProgress.map(renderTask).join('')
        : '<div class="empty-state">No tasks in progress</div>';

      document.getElementById('completedTasks').innerHTML = completed.length
        ? completed.map(renderTask).join('')
        : '<div class="empty-state">No completed tasks</div>';

      document.getElementById('blockedTasks').innerHTML = blocked.length
        ? blocked.map(renderTask).join('')
        : '<div class="empty-state">No blocked tasks</div>';
    }

    // Initial load
    fetchData();

    // Auto-refresh every 3 seconds
    setInterval(fetchData, 3000);
  </script>
</body>
</html>`;
  }
}

module.exports = IntegratedTaskManager;
