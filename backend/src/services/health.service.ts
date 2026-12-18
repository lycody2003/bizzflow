
import database from '@configs/database'
import configEnv from '@configs/env'

class HealthService {
  getHealthStatus() {
    const databaseStatus = database.getStatus()
    const isHealthy = databaseStatus === 'connected'

    return {
      application: configEnv.APP_NAME,
      version: configEnv.APP_VERSION,
      status: isHealthy ? 'ok' : 'error',
      database: databaseStatus,
      environment: configEnv.NODE_ENV,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    }
  }
}

export default new HealthService()
