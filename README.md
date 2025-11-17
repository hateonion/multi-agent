# Task Manager Skill for Claude Code

A Claude Code skill that enables autonomous multi-agent task execution with real-time collaboration through an integrated chatroom and interactive dashboard.

## Installation

This skill is installed at `~/.claude/skills/task-manager/`

## Configuration

The skill runs an embedded task manager server with:
- **Host**: `localhost`
- **Port**: `3001`
- **Working Directory**: Current directory where skill is invoked

To change these defaults, modify the `CONFIG` object in `skill.md`.

## Auto-Start Behavior

When you invoke this skill in a directory containing a `*plan.md` file:
1. Automatically starts the embedded task manager server
2. Loads the plan file into tasks
3. Opens the interactive dashboard at http://localhost:3001
4. Ready for agent spawning and task execution

## Usage

Once installed, invoke the skill in Claude Code using:

```
Use the task-manager skill to [command]
```

### Common Commands

**Check system status:**
```
Use the task-manager skill to check status
```

**Start the server:**
```
Use the task-manager skill to start server
```

**Load a plan:**
```
Use the task-manager skill to load plan from /path/to/plan.md
```

**View tasks:**
```
Use the task-manager skill to show all tasks
```

**View available tasks only:**
```
Use the task-manager skill to show available tasks
```

**Spawn a new agent:**
```
Use the task-manager skill to spawn agent
```

**Toggle autospawn:**
```
Use the task-manager skill to toggle autospawn
```

**View chatroom messages:**
```
Use the task-manager skill to show chat
```

**Send a message to agents:**
```
Use the task-manager skill to send message "Check the API docs for implementation details"
```

**Monitor progress:**
```
Use the task-manager skill to monitor progress
```

**Open dashboard:**
```
Use the task-manager skill to open dashboard
```

## Features

- **Server Management**: Start, stop, and check server status
- **Task Operations**: View, claim, complete, and release tasks
- **Agent Management**: Spawn, monitor, and remove agents
- **Plan Loading**: Parse markdown checklists into executable tasks
- **Real-time Monitoring**: View system statistics and progress
- **Formatted Output**: Clean, readable task and agent status displays

## Architecture

The skill consists of:

- `skill.md` - Main skill prompt with commands and examples
- `lib/client.js` - HTTP client for task manager API
- `lib/server.js` - Server lifecycle management
- `lib/formatter.js` - Output formatting utilities
- `package.json` - Package metadata
- `test.js` - Test script to verify installation

## Testing

Run the test script to verify the skill is working:

```bash
node ~/.claude/skills/task-manager/test.js
```

This will check:
- Server status
- API connectivity
- Task retrieval
- Agent listing
- Statistics formatting

## Task Manager API

The skill connects to a task manager server that provides:

- **RESTful API** for task and agent operations
- **SQLite database** for atomic task claiming (prevents race conditions)
- **WebSocket support** for real-time updates
- **Heartbeat monitoring** for agent health
- **Automatic timeout** and task reassignment
- **Dependency resolution** for blocked tasks

## Examples

### Start a new project

```
Use the task-manager skill to:
1. Start the server
2. Load plan from ./implementation.md
3. Show statistics
4. Enable autospawn
```

### Monitor ongoing work

```
Use the task-manager skill to show:
- Current statistics
- Active agents
- In-progress tasks
```

### Manual intervention

```
Use the task-manager skill to:
- Show blocked tasks
- Release task #5
- Spawn 2 more agents
```

## Requirements

- Node.js (built-in modules only, no external dependencies)
- Task manager server at configured path
- Network access to localhost:3001 (or configured port)

## Troubleshooting

**"Server not running"**
- Start the server manually: `cd /path/to/task-manager && node server/server.js`
- Or use the skill: "Use the task-manager skill to start server"

**"Connection refused"**
- Verify server is running on the correct port
- Check firewall settings
- Ensure task manager path is correct in CONFIG

**"Tasks not loading"**
- Verify markdown plan file path is absolute
- Check plan file format (use markdown checklists)
- Ensure server has read access to plan file

## Development

To modify the skill:

1. Edit files in `~/.claude/skills/task-manager/`
2. Test changes with `node test.js`
3. Reload Claude Code to pick up changes

## License

MIT
