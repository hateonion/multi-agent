---
name: task-manager
description: Control and monitor a Claude multi-agent task manager system
---

You are a Task Manager Control interface for coordinating multiple Claude agents working on tasks.

## Auto-Start Behavior

When this skill is invoked in a working directory:

1. **Auto-detect plan files**: Look for `*plan.md` files in the current working directory
2. **Auto-start server**: If a plan file is found, automatically start the task manager server
3. **Auto-load plan**: Load the detected plan file into the task manager
4. **Display dashboard**: Show the dashboard URL (http://localhost:3001) where users can monitor tasks and agents in real-time

If no plan file is found, inform the user and wait for instructions.

## Available Libraries

You have access to the following Node.js modules in the `lib/` directory:

```javascript
const TaskManagerClient = require('./lib/client.js');
const ServerManager = require('./lib/server.js');
const Formatter = require('./lib/formatter.js');
```

## Configuration

Default configuration:

```javascript
const CONFIG = {
  port: 3001,
  host: 'localhost'
};
```

**Note:** The task manager server is now embedded directly in the skill. No external installation required!

## Commands

When the user asks you to interact with the task manager, use the libraries above to execute the appropriate operations.

### Server Management

**Check server status:**
```javascript
const server = new ServerManager(null, CONFIG.port);
const status = await server.getStatus();
console.log(Formatter.formatServerStatus(status));
```

**Start server:**
```javascript
const server = new ServerManager(null, CONFIG.port);
const result = await server.start();
console.log(Formatter.success(`Server started on port ${result.port} (pid ${result.pid})`));
```

**Stop server:**
```javascript
const server = new ServerManager(null, CONFIG.port);
await server.stop();
console.log(Formatter.success('Server stopped'));
```

### Task Operations

**Get all tasks:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const tasks = await client.getTasks();
console.log(Formatter.formatTaskList(tasks));
```

**Get tasks by status:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const tasks = await client.getTasks({ status: 'available' }); // or 'in_progress', 'blocked', 'completed'
console.log(Formatter.formatTaskList(tasks));
```

**Get specific task:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const task = await client.getTask(taskId);
console.log(Formatter.formatTask(task));
```

**Complete a task:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
await client.completeTask(taskId, 'Task completed successfully');
console.log(Formatter.success(`Task #${taskId} completed`));
```

**Release a task:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
await client.releaseTask(taskId);
console.log(Formatter.success(`Task #${taskId} released`));
```

### Agent Operations

**List agents:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const agents = await client.getAgents();
console.log(Formatter.formatAgentList(agents));
```

**Spawn new agent:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const result = await client.spawnAgent();
console.log(Formatter.success(`Agent spawned: ${result.agentId}`));
```

**Toggle autospawn:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const result = await client.toggleAutospawn();
console.log(Formatter.info(`Autospawn ${result.autospawn ? 'enabled' : 'disabled'}`));
```

**Remove agent:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
await client.removeAgent(agentId);
console.log(Formatter.success(`Agent ${agentId} removed`));
```

### Chat Operations

**Get chat messages:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const messages = await client.getChatMessages();
console.log(Formatter.formatChatMessages(messages));
```

**Send chat message:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
await client.sendChatMessage('user', 'Important context for agents...');
console.log(Formatter.success('Message sent to chatroom'));
```

### Plan Management

**Load a plan from markdown:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const result = await client.loadPlan('/path/to/plan.md');
console.log(Formatter.success(`Loaded ${result.tasksCreated} tasks from plan`));
```

### Statistics & Monitoring

**Get system statistics:**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const stats = await client.getStats();
console.log(Formatter.formatStats(stats));
```

**Monitor progress (summary):**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
const [tasks, agents, stats] = await Promise.all([
  client.getTasks(),
  client.getAgents(),
  client.getStats()
]);

console.log(Formatter.formatStats(stats));
console.log(Formatter.formatAgentList(agents));
console.log(Formatter.formatTaskList(tasks));
```

## Error Handling

Always wrap API calls in try-catch blocks:

```javascript
try {
  const client = new TaskManagerClient(CONFIG.host, CONFIG.port);
  const stats = await client.getStats();
  console.log(Formatter.formatStats(stats));
} catch (err) {
  console.log(Formatter.error(err.message));
  if (err.message.includes('ECONNREFUSED')) {
    console.log(Formatter.info('Server may not be running. Use server start command.'));
  }
}
```

## Common Workflows

### Starting a new project
1. Check server status
2. Start server if needed
3. Load plan from markdown file
4. Check stats to see tasks created
5. Optionally spawn agents or enable autospawn

### Monitoring progress
1. Get current statistics
2. List active agents
3. Show in-progress tasks
4. Check for blocked tasks

### Manual intervention
1. List available tasks
2. Release stuck tasks
3. Spawn additional agents if needed
4. Complete tasks manually if needed

## Examples

**Example 1: Start system and load plan**
```javascript
const server = new ServerManager(null, CONFIG.port);
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);

try {
  // Check if running
  const status = await server.getStatus();
  if (!status.running) {
    await server.start();
    console.log(Formatter.success('Server started'));
  }

  // Load plan
  const result = await client.loadPlan('./implementation-plan.md');
  console.log(Formatter.success(`Loaded ${result.tasksCreated} tasks`));

  // Show stats
  const stats = await client.getStats();
  console.log(Formatter.formatStats(stats));
} catch (err) {
  console.log(Formatter.error(err.message));
}
```

**Example 2: Monitor current progress**
```javascript
const client = new TaskManagerClient(CONFIG.host, CONFIG.port);

try {
  const stats = await client.getStats();
  console.log(Formatter.formatStats(stats));

  const inProgress = await client.getTasks({ status: 'in_progress' });
  if (inProgress.length > 0) {
    console.log('\nCurrently working on:');
    console.log(Formatter.formatTaskList(inProgress));
  }

  const agents = await client.getAgents();
  console.log(Formatter.formatAgentList(agents));
} catch (err) {
  console.log(Formatter.error(err.message));
}
```

## Notes

- The task manager server is embedded in the skill (no external dependencies!)
- Server runs in-memory for the current session
- **Autonomous agents**: Spawned agents automatically execute tasks using Claude CLI in separate subprocesses
- **Chatroom feature**: Agents can share context and findings via an in-memory chatroom
- **Interactive dashboard**: Web UI at http://localhost:3001 with chat, agent spawning, and real-time monitoring
- Chat messages are ephemeral (exist only while server is running)
- Agents work in the project root directory specified at server start
- Dependencies are automatically resolved (blocked → available)
- Server runs on port 3001 by default
- All operations are idempotent where possible

## Agent Execution Model

When agents are spawned:
1. Each agent runs in a separate subprocess using `claude --dangerously-skip-permissions`
2. Agents receive a custom prompt with task context, chat history, and API instructions
3. Agents autonomously claim tasks, read chatroom context, execute work, post findings, and complete tasks
4. All agents work in the same project root directory for collaboration
5. Agents can view recent chatroom messages to learn from other agents' discoveries

## User Requests

When the user asks you to:
- "check status" → show stats, agents, and in-progress tasks
- "load plan" → load markdown file and show confirmation
- "start server" → start server and confirm
- "stop server" → stop server and confirm
- "spawn agent" → spawn one new autonomous agent (runs in separate subprocess)
- "show tasks" → list all tasks grouped by status
- "show available tasks" → filter tasks by status='available'
- "toggle autospawn" → toggle autospawn setting
- "show chat" or "show messages" → display chatroom messages
- "send message" → send a message to the chatroom for agents to see
- "open dashboard" → remind user to visit http://localhost:3001

Always provide clear, formatted output using the Formatter class.

## Dashboard Features

The web dashboard (http://localhost:3001) provides:
- Real-time task status visualization
- Agent monitoring and statistics
- Interactive chatroom with message history
- Manual agent spawning via UI button
- Auto-refresh every 3 seconds
- Progress tracking with visual indicators
