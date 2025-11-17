class Formatter {
  static formatTask(task) {
    const status = this.getStatusIcon(task.status);
    const assignee = task.assignedAgentId || 'unassigned';
    const deps = task.dependencies?.length ? ` [deps: ${task.dependencies.join(', ')}]` : '';
    const description = task.content || task.description || 'No description';

    return `${status} Task #${task.id}: ${description}
   Status: ${task.status} | Assigned: ${assignee}${deps}`;
  }

  static formatTaskList(tasks) {
    if (!tasks || tasks.length === 0) {
      return 'No tasks found';
    }

    const grouped = this.groupBy(tasks, 'status');
    let output = '';

    const order = ['available', 'in_progress', 'blocked', 'completed'];
    for (const status of order) {
      if (grouped[status]) {
        output += `\n${status.toUpperCase()} (${grouped[status].length}):\n`;
        grouped[status].forEach((task) => {
          output += `  ${this.formatTask(task)}\n`;
        });
      }
    }

    return output;
  }

  static formatAgent(agent) {
    const status = agent.status === 'active' ? '✓' : '✗';
    const task = agent.current_task ? `working on #${agent.current_task}` : 'idle';
    const lastSeen = this.timeAgo(agent.last_heartbeat);

    return `${status} Agent ${agent.id}: ${agent.status} (${task}) - seen ${lastSeen}`;
  }

  static formatAgentList(agents) {
    if (!agents || agents.length === 0) {
      return 'No agents registered';
    }

    let output = `\nAGENTS (${agents.length}):\n`;
    agents.forEach((agent) => {
      output += `  ${this.formatAgent(agent)}\n`;
    });

    return output;
  }

  static formatStats(stats) {
    const { tasks, agents, chat, autospawn } = stats;

    return `
TASK MANAGER STATISTICS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Tasks:
  Available:   ${tasks.available || 0}
  In Progress: ${tasks.in_progress || 0}
  Blocked:     ${tasks.blocked || 0}
  Completed:   ${tasks.completed || 0}
  Total:       ${tasks.total || 0}

Agents:
  Active:      ${agents.active || 0}
  Inactive:    ${agents.inactive || 0}
  Total:       ${agents.total || 0}

Chat:
  Messages:    ${chat?.totalMessages || 0}

Settings:
  Autospawn:   ${autospawn ? 'enabled' : 'disabled'}
`;
  }

  static formatChatMessage(msg) {
    const time = new Date(msg.timestamp).toLocaleTimeString();
    const sender = msg.agentId.padEnd(15);
    return `[${time}] ${sender} | ${msg.message}`;
  }

  static formatChatMessages(messages) {
    if (!messages || messages.length === 0) {
      return 'No chat messages';
    }

    let output = `\nCHATROOM MESSAGES (${messages.length}):\n`;
    output += '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    messages.forEach((msg) => {
      output += `${this.formatChatMessage(msg)}\n`;
    });

    return output;
  }

  static formatServerStatus(status) {
    if (!status.running) {
      return `Server: NOT RUNNING (port ${status.port})`;
    }
    return `Server: RUNNING (port ${status.port}, pid ${status.pid})`;
  }

  static getStatusIcon(status) {
    const icons = {
      available: '○',
      in_progress: '◐',
      blocked: '⊗',
      completed: '●',
    };
    return icons[status] || '?';
  }

  static groupBy(array, key) {
    return array.reduce((result, item) => {
      const group = item[key];
      if (!result[group]) {
        result[group] = [];
      }
      result[group].push(item);
      return result;
    }, {});
  }

  static timeAgo(timestamp) {
    const seconds = Math.floor((Date.now() - new Date(timestamp)) / 1000);

    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
  }

  static success(message) {
    return `✓ ${message}`;
  }

  static error(message) {
    return `✗ Error: ${message}`;
  }

  static info(message) {
    return `ℹ ${message}`;
  }
}

module.exports = Formatter;
