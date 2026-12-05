import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : null;

    const errorMessage =
      typeof exceptionResponse === 'object' && exceptionResponse !== null
        ? (exceptionResponse as any).message || (exceptionResponse as any).error
        : exception instanceof Error
          ? exception.message
          : 'Internal server error';

    const tenantId = request.headers['x-hotel-id'] || 'no-tenant';

    this.logger.error(
      `[Tenant: ${tenantId}] ${request.method} ${request.url} - Status ${status} - Error: ${JSON.stringify(errorMessage)}`,
      exception instanceof Error ? exception.stack : undefined,
    );

    response.status(status).json({
      success: false,
      statusCode: status,
      message: Array.isArray(errorMessage) ? errorMessage.join(', ') : errorMessage,
      error: exception instanceof Error ? exception.name : 'UnknownError',
      meta: {
        tenantId,
        path: request.url,
      },
      timestamp: new Date().toISOString(),
    });
  }
}
