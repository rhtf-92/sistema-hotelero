import { Injectable, Logger } from '@nestjs/common';

export interface KnowledgeItem {
  id: string;
  hotelId: string;
  category: 'POLICIES' | 'AMENITIES' | 'GASTRONOMY' | 'SERVICES' | 'TOURS' | 'CHECKIN_CHECKOUT';
  question: string;
  answer: string;
  keywords: string[];
}

export interface SearchResult extends KnowledgeItem {
  score: number;
}

@Injectable()
export class KnowledgeBaseService {
  private readonly logger = new Logger(KnowledgeBaseService.name);

  // Per-hotel isolated RAG knowledge items registered dynamically at runtime
  private readonly tenantCorpus = new Map<string, KnowledgeItem[]>();

  // Universal hospitality baseline policies applicable to any provisioned hotel
  private readonly defaultHospitalityCorpus: KnowledgeItem[] = [
    {
      id: 'global-checkin-01',
      hotelId: '*',
      category: 'CHECKIN_CHECKOUT',
      question: '¿Cuáles son los horarios de Check-in y Check-out?',
      answer:
        'El Check-in estándar es a partir de las 14:00 hrs y el Check-out es hasta las 12:00 hrs. Early Check-in y Late Check-out están sujetos a disponibilidad en recepción. Ofrecemos custodia de equipaje sin costo.',
      keywords: ['checkin', 'checkout', 'horario', 'ingreso', 'salida', 'tarde', 'equipaje', 'maletas'],
    },
    {
      id: 'global-igv-02',
      hotelId: '*',
      category: 'POLICIES',
      question: '¿Los turistas extranjeros pagan IGV en el alojamiento?',
      answer:
        'De acuerdo al Decreto Legislativo N° 919 (SUNAT), los huéspedes extranjeros no domiciliados en Perú con Pasaporte o Carné de Extranjería y estadía menor a 60 días están exonerados del 18% de IGV en hospedaje.',
      keywords: ['igv', 'impuesto', 'extranjero', 'pasaporte', 'exoneracion', 'sunat', 'factura', 'boleta'],
    },
    {
      id: 'global-breakfast-03',
      hotelId: '*',
      category: 'GASTRONOMY',
      question: '¿En qué horario se sirve el desayuno y servicio de restaurante?',
      answer:
        'El desayuno se sirve diariamente en el restaurante del hotel entre las 06:30 y 10:00 hrs. También contamos con room service y carta de platos regionales e internacionales.',
      keywords: ['desayuno', 'buffet', 'comida', 'restaurante', 'horario desayuno', 'cafe', 'alimentacion'],
    },
    {
      id: 'global-wifi-04',
      hotelId: '*',
      category: 'AMENITIES',
      question: '¿Las habitaciones cuentan con Wi-Fi de alta velocidad y servicios ejecutivos?',
      answer:
        'Sí, todas las habitaciones y áreas comunes cuentan con Wi-Fi de fibra óptica de alta velocidad sin costo adicional, además de soporte de impresión y asistencia en recepción.',
      keywords: ['wifi', 'internet', 'business', 'trabajo', 'corporativo', 'habitacion', 'servicios'],
    },
    {
      id: 'global-transfer-05',
      hotelId: '*',
      category: 'SERVICES',
      question: '¿Ofrecen coordinación de traslados al aeropuerto o terminal?',
      answer:
        'Sí, recepción coordina traslados privados seguros hacia y desde el aeropuerto o terminal terrestre las 24 horas. Recomendamos solicitarlo con al menos 12 horas de anticipación.',
      keywords: ['aeropuerto', 'traslado', 'shuttle', 'taxi', 'transporte', 'vuelo', 'terminal'],
    },
  ];

  registerHotelKnowledge(
    hotelId: string,
    items: Array<Omit<KnowledgeItem, 'hotelId'>>,
  ): void {
    const existing = this.tenantCorpus.get(hotelId) || [];
    const normalized = items.map((item) => ({ ...item, hotelId }));
    this.tenantCorpus.set(hotelId, [...existing, ...normalized]);
  }

  clearHotelKnowledge(hotelId: string): void {
    this.tenantCorpus.delete(hotelId);
  }

  async search(
    hotelId: string,
    query: string,
    topK = 3,
  ): Promise<Array<SearchResult & { content: string }>> {
    const results = await this.searchKnowledgeBase(hotelId, query, topK);
    return results.map((r) => ({ ...r, content: `${r.question} ${r.answer}` }));
  }

  /**
   * Búsqueda semántica por similitud con aislamiento estricto por hotelId
   */
  async searchKnowledgeBase(
    hotelId: string,
    query: string,
    topK = 3,
  ): Promise<SearchResult[]> {
    const normalizedQuery = this.tokenize(query);
    const tenantItems = this.tenantCorpus.get(hotelId) || [];
    const candidateItems = [...tenantItems, ...this.defaultHospitalityCorpus];

    const scored = candidateItems.map((item) => {
      const score = this.calculateSimilarity(normalizedQuery, item);
      return { ...item, score };
    });

    const results = scored
      .filter((s) => s.score > 0.15)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        // Prefer hotel-specific knowledge over universal baseline on ties
        return (b.hotelId === hotelId ? 1 : 0) - (a.hotelId === hotelId ? 1 : 0);
      })
      .slice(0, topK);

    this.logger.debug(
      `RAG Search for [${hotelId}] with query "${query}": Found ${results.length} matches (Top score: ${results[0]?.score?.toFixed(3) || 0})`,
    );

    return results;
  }

  private calculateSimilarity(queryTokens: string[], item: KnowledgeItem): number {
    const questionTokens = this.tokenize(item.question);
    const answerTokens = this.tokenize(item.answer);
    const keywordsTokens = item.keywords.flatMap((k) => this.tokenize(k));

    let matches = 0;
    for (const token of queryTokens) {
      if (keywordsTokens.includes(token)) {
        matches += 2.0;
      } else if (questionTokens.includes(token)) {
        matches += 1.5;
      } else if (answerTokens.includes(token)) {
        matches += 0.8;
      }
    }

    const totalWeight = Math.max(queryTokens.length, 1);
    const normalizedScore = Math.min(1.0, matches / (totalWeight * 1.5));
    return Number(normalizedScore.toFixed(3));
  }

  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2);
  }
}
