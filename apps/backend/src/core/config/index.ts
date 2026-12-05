export interface AppConfig {
  nodeEnv: string;
  port: number;
  apiPrefix: string;
  corsOrigins: string[];
  controlPlaneDbUrl: string;
  redis: {
    host: string;
    port: number;
    password?: string;
  };
  jwt: {
    secret: string;
    expiresIn: string;
  };
  payments: {
    mercadoPagoAccessToken?: string;
    culqiSecretKey?: string;
    niubizMerchantId?: string;
  };
  sunat: {
    environment: 'beta' | 'production';
    solUser?: string;
    solPassword?: string;
    certPath?: string;
  };
}

export const configuration = (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3001', 10),
  apiPrefix: process.env.API_PREFIX || 'api/v1',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(','),
  controlPlaneDbUrl:
    process.env.CONTROL_DATABASE_URL ||
    process.env.CONTROL_PLANE_DATABASE_URL ||
    `postgresql://${process.env.POSTGRES_USER || 'pms_admin'}:${process.env.POSTGRES_PASSWORD || 'pms_secure_pass123'}@localhost:${process.env.POSTGRES_PORT || '5433'}/pms_global_control?schema=public`,
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'super-secret-enterprise-jwt-key-change-in-prod',
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },
  payments: {
    mercadoPagoAccessToken: process.env.MERCADOPAGO_ACCESS_TOKEN,
    culqiSecretKey: process.env.CULQI_SECRET_KEY,
    niubizMerchantId: process.env.NIUBIZ_MERCHANT_ID,
  },
  sunat: {
    environment: (process.env.SUNAT_ENVIRONMENT as 'beta' | 'production') || 'beta',
    solUser: process.env.SUNAT_SOL_USER,
    solPassword: process.env.SUNAT_SOL_PASSWORD,
    certPath: process.env.SUNAT_CERT_PATH,
  },
});
