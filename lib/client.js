const http = require('http');

class TaskManagerClient {
  constructor(host = 'localhost', port = 3001) {
    this.host = host;
    this.port = port;
    this.baseUrl = `http://${host}:${port}`;
  }

  async request(method, path, body = null) {
    return new Promise((resolve, reject) => {
      const options = {
        hostname: this.host,
        port: this.port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
        },
      };

      const req = http.request(options, (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          try {
            const parsed = data ? JSON.parse(data) : {};
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(parsed);
            } else {
              reject(new Error(`HTTP ${res.statusCode}: ${parsed.error || data}`));
            }
          } catch (err) {
            reject(new Error(`Failed to parse response: ${err.message}`));
          }
        });
      });

      req.on('error', (err) => {
        reject(new Error(`Request failed: ${err.message}`));
      });

      if (body) {
        req.write(JSON.stringify(body));
      }

      req.end();
    });
  }

  async get(path) {
    return this.request('GET', path);
  }

  async post(path, body) {
    return this.request('POST', path, body);
  }

  async put(path, body) {
    return this.request('PUT', path, body);
  }

  // Task operations
  async getTasks(filters = {}) {
    const params = new URLSearchParams(filters);
    const query = params.toString() ? `?${params.toString()}` : '';
    return this.get(`/api/tasks${query}`);
  }

  async getTask(taskId) {
    return this.get(`/api/tasks/${taskId}`);
  }

  async claimTask(agentId) {
    return this.post('/api/tasks/claim', { agentId });
  }

  async completeTask(taskId, notes = '') {
    return this.post(`/api/tasks/${taskId}/complete`, { notes });
  }

  async releaseTask(taskId) {
    return this.post(`/api/tasks/${taskId}/release`, {});
  }

  async addTaskNote(taskId, note) {
    return this.post(`/api/tasks/${taskId}/notes`, { note });
  }

  // Agent operations
  async getAgents() {
    return this.get('/api/agents');
  }

  async registerAgent(agentId, capabilities = {}) {
    return this.post('/api/agents/register', { agentId, capabilities });
  }

  async heartbeat(agentId) {
    return this.post('/api/agents/heartbeat', { agentId });
  }

  async updateAgentStatus(agentId, status, currentTask = null) {
    return this.post('/api/agents/status', { agentId, status, currentTask });
  }

  async spawnAgent() {
    return this.post('/api/agents/spawn', {});
  }

  async toggleAutospawn() {
    return this.post('/api/agents/autospawn/toggle', {});
  }

  async removeAgent(agentId) {
    return this.post('/api/agents/remove', { agentId });
  }

  // Plan operations
  async loadPlan(planPath) {
    return this.post('/api/load-plan', { planPath });
  }

  // Stats
  async getStats() {
    return this.get('/api/stats');
  }

  // Chat operations
  async getChatMessages() {
    return this.get('/api/chat/messages');
  }

  async sendChatMessage(agentId, message) {
    return this.post('/api/chat/send', { agentId, message });
  }

  // Health check
  async ping() {
    try {
      await this.get('/api/stats');
      return true;
    } catch (err) {
      return false;
    }
  }
}

module.exports = TaskManagerClient;
