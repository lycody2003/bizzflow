
import type { Request, Response } from 'express'
import healthService from '@services/health.service'
import responseHelper from '@shared-helpers/response.helper'

class HealthController {
  getHealth = (_req: Request, res: Response): Response => {
    const health = healthService.getHealthStatus()

    if (health.status !== 'ok') {
      return responseHelper.error(
        res,
        'Application is not ready',
        503,
        {
          database: health.database,
        },
      )
    }

    return responseHelper.success(
      res,
      'Application is healthy',
      health,
    )
  }
}

export default new HealthController()
