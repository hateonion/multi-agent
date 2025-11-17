const { exec } = require('child_process');
const IntegratedTaskManager = require('./integrated-server');

class ServerManager {
  constructor(taskManagerPath = null, port = 3001) {
    this.port = port;
    this.taskManager = null;
  }

  async isRunning() {
    return new Promise((resolve) => {
      exec(`lsof -ti:${this.port}`, (error, stdout) => {
        resolve(!!stdout.trim());
      });
    });
  }

  async start() {
    if (await this.isRunning()) {
      throw new Error(`Server already running on port ${this.port}`);
    }

    this.taskManager = new IntegratedTaskManager(this.port);

    try {
      const result = await this.taskManager.start();
      return result;
    } catch (err) {
      this.taskManager = null;
      throw err;
    }
  }

  async stop() {
    if (this.taskManager) {
      const result = await this.taskManager.stop();
      this.taskManager = null;
      return result;
    }

    // Fallback: kill any process on the port
    return new Promise((resolve, reject) => {
      exec(`lsof -ti:${this.port} | xargs kill`, (error, stdout, stderr) => {
        if (error && !error.message.includes('No such process')) {
          reject(new Error(`Failed to stop server: ${stderr}`));
        } else {
          resolve({ message: 'Server stopped' });
        }
      });
    });
  }

  async getStatus() {
    const running = await this.isRunning();

    if (!running) {
      return { running: false, port: this.port };
    }

    return new Promise((resolve) => {
      exec(`lsof -ti:${this.port}`, (error, stdout) => {
        const pid = stdout.trim();
        resolve({
          running: true,
          port: this.port,
          pid: pid || 'unknown',
        });
      });
    });
  }
}

module.exports = ServerManager;
