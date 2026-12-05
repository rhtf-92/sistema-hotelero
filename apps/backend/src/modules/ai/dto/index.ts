import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsBoolean } from 'class-validator';

export class ChatRequestDto {
  @ApiProperty({
    example: 'Hola, ¿tienen habitaciones matrimoniales disponibles para este fin de semana?',
    description: 'Mensaje del huésped o usuario',
  })
  @IsString()
  @IsNotEmpty()
  message!: string;

  @ApiPropertyOptional({
    example: 'sess-c84b1234',
    description: 'Identificador único de sesión conversacional (Redis)',
  })
  @IsOptional()
  @IsString()
  sessionId?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Indica si el huésped es extranjero para exoneración de IGV (DL 919)',
  })
  @IsOptional()
  @IsBoolean()
  isForeigner?: boolean;

  @ApiPropertyOptional({
    example: '+51987654321',
    description: 'Número de WhatsApp o identificador del remitente',
  })
  @IsOptional()
  @IsString()
  senderId?: string;
}

export class ChatResponseDto {
  @ApiProperty({ description: 'Respuesta generada por el agente de IA' })
  reply!: string;

  @ApiProperty({ description: 'ID de la sesión conversacional en Redis' })
  sessionId!: string;

  @ApiProperty({ description: 'Indica si la conversación fue derivada a un recepcionista humano' })
  escalatedToHuman!: boolean;

  @ApiProperty({ description: 'Herramientas (tools/function calls) ejecutadas' })
  toolCallsExecuted!: string[];

  @ApiProperty({ description: 'Código del hotel resuelto' })
  hotelCode!: string;

  @ApiProperty({ description: 'Marca de tiempo ISO 8601' })
  timestamp!: string;
}
