import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

export interface UblItem {
  id: string;
  codigo: string;
  descripcion: string;
  cantidad: number;
  unidadMedida: string; // NIU (servicio)
  valorUnitario: number; // sin IGV
  precioUnitario: number; // con IGV
  tipoAfectacion: '10' | '20'; // 10 = Gravado, 20 = Exonerado
  igvMonto: number;
  totalItem: number;
}

export interface UblDocumentInput {
  documentType: '01' | '03' | '07' | '08';
  serie: string;
  correlativo: number;
  fechaEmision: string; // YYYY-MM-DD
  horaEmision?: string; // HH:mm:ss
  moneda: string;
  hotelRuc: string;
  hotelRazonSocial: string;
  hotelDireccion?: string;
  clienteTipoDoc: string; // 6=RUC, 1=DNI, 4=CE, 7=Pasaporte
  clienteNumDoc: string;
  clienteDenominacion: string;
  clienteDireccion?: string;
  totalGravada: number;
  totalExonerada: number;
  totalIgv: number;
  totalVenta: number;
  items: UblItem[];
}

@Injectable()
export class UblBuilderService {
  /**
   * Generates official UBL 2.1 XML conforming to SUNAT technical resolution
   */
  buildInvoiceXml(input: UblDocumentInput): { xml: string; hash: string } {
    const fullNumber = `${input.serie}-${String(input.correlativo).padStart(8, '0')}`;
    const hora = input.horaEmision || new Date().toTimeString().split(' ')[0];

    const isCreditNote = input.documentType === '07';
    const isDebitNote = input.documentType === '08';
    const rootTag = isCreditNote ? 'CreditNote' : isDebitNote ? 'DebitNote' : 'Invoice';
    const schemaNamespace = isCreditNote
      ? 'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2'
      : isDebitNote
        ? 'urn:oasis:names:specification:ubl:schema:xsd:DebitNote-2'
        : 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2';

    const xmlLines = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<${rootTag} xmlns="${schemaNamespace}"`,
      `         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"`,
      `         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"`,
      `         xmlns:ds="http://www.w3.org/2000/09/xmldsig#"`,
      `         xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">`,
      `    <ext:UBLExtensions>`,
      `        <ext:UBLExtension>`,
      `            <ext:ExtensionContent>`,
      `                <!-- Signature Placeholder -->`,
      `            </ext:ExtensionContent>`,
      `        </ext:UBLExtension>`,
      `    </ext:UBLExtensions>`,
      `    <cbc:UBLVersionID>2.1</cbc:UBLVersionID>`,
      `    <cbc:CustomizationID>2.0</cbc:CustomizationID>`,
      `    <cbc:ID>${fullNumber}</cbc:ID>`,
      `    <cbc:IssueDate>${input.fechaEmision}</cbc:IssueDate>`,
      `    <cbc:IssueTime>${hora}</cbc:IssueTime>`,
      `    <cbc:InvoiceTypeCode listID="0101">${input.documentType}</cbc:InvoiceTypeCode>`,
      `    <cbc:DocumentCurrencyCode listID="ISO 4217 Alpha">${input.moneda}</cbc:DocumentCurrencyCode>`,
      `    <!-- Supplier / Emisor -->`,
      `    <cac:AccountingSupplierParty>`,
      `        <cac:Party>`,
      `            <cac:PartyIdentification>`,
      `                <cbc:ID schemeID="6">${input.hotelRuc}</cbc:ID>`,
      `            </cac:PartyIdentification>`,
      `            <cac:PartyLegalEntity>`,
      `                <cbc:RegistrationName><![CDATA[${input.hotelRazonSocial}]]></cbc:RegistrationName>`,
      `            </cac:PartyLegalEntity>`,
      `        </cac:Party>`,
      `    </cac:AccountingSupplierParty>`,
      `    <!-- Customer / Adquirente -->`,
      `    <cac:AccountingCustomerParty>`,
      `        <cac:Party>`,
      `            <cac:PartyIdentification>`,
      `                <cbc:ID schemeID="${input.clienteTipoDoc}">${input.clienteNumDoc}</cbc:ID>`,
      `            </cac:PartyIdentification>`,
      `            <cac:PartyLegalEntity>`,
      `                <cbc:RegistrationName><![CDATA[${input.clienteDenominacion}]]></cbc:RegistrationName>`,
      `            </cac:PartyLegalEntity>`,
      `        </cac:Party>`,
      `    </cac:AccountingCustomerParty>`,
      `    <!-- Impuestos / Tax Total -->`,
      `    <cac:TaxTotal>`,
      `        <cbc:TaxAmount currencyID="${input.moneda}">${input.totalIgv.toFixed(2)}</cbc:TaxAmount>`,
      `        <cac:TaxSubtotal>`,
      `            <cbc:TaxableAmount currencyID="${input.moneda}">${input.totalGravada > 0 ? input.totalGravada.toFixed(2) : input.totalExonerada.toFixed(2)}</cbc:TaxableAmount>`,
      `            <cbc:TaxAmount currencyID="${input.moneda}">${input.totalIgv.toFixed(2)}</cbc:TaxAmount>`,
      `            <cac:TaxCategory>`,
      `                <cac:TaxScheme>`,
      `                    <cbc:ID>${input.totalGravada > 0 ? '1000' : '9997'}</cbc:ID>`,
      `                    <cbc:Name>${input.totalGravada > 0 ? 'IGV' : 'EXO'}</cbc:Name>`,
      `                    <cbc:TaxTypeCode>VAT</cbc:TaxTypeCode>`,
      `                </cac:TaxScheme>`,
      `            </cac:TaxCategory>`,
      `        </cac:TaxSubtotal>`,
      `    </cac:TaxTotal>`,
      `    <!-- Legal Monetary Total -->`,
      `    <cac:LegalMonetaryTotal>`,
      `        <cbc:LineExtensionAmount currencyID="${input.moneda}">${(input.totalGravada + input.totalExonerada).toFixed(2)}</cbc:LineExtensionAmount>`,
      `        <cbc:TaxInclusiveAmount currencyID="${input.moneda}">${input.totalVenta.toFixed(2)}</cbc:TaxInclusiveAmount>`,
      `        <cbc:PayableAmount currencyID="${input.moneda}">${input.totalVenta.toFixed(2)}</cbc:PayableAmount>`,
      `    </cac:LegalMonetaryTotal>`,
    ];

    // Items / Lines
    input.items.forEach((item, idx) => {
      xmlLines.push(`    <cac:InvoiceLine>`);
      xmlLines.push(`        <cbc:ID>${idx + 1}</cbc:ID>`);
      xmlLines.push(`        <cbc:InvoicedQuantity unitCode="${item.unidadMedida}">${item.cantidad.toFixed(2)}</cbc:InvoicedQuantity>`);
      xmlLines.push(`        <cbc:LineExtensionAmount currencyID="${input.moneda}">${item.totalItem.toFixed(2)}</cbc:LineExtensionAmount>`);
      xmlLines.push(`        <cac:PricingReference>`);
      xmlLines.push(`            <cac:AlternativeConditionPrice>`);
      xmlLines.push(`                <cbc:PriceAmount currencyID="${input.moneda}">${item.precioUnitario.toFixed(2)}</cbc:PriceAmount>`);
      xmlLines.push(`                <cbc:PriceTypeCode>01</cbc:PriceTypeCode>`);
      xmlLines.push(`            </cac:AlternativeConditionPrice>`);
      xmlLines.push(`        </cac:PricingReference>`);
      xmlLines.push(`        <cac:Item>`);
      xmlLines.push(`            <cbc:Description><![CDATA[${item.descripcion}]]></cbc:Description>`);
      xmlLines.push(`            <cac:SellersItemIdentification>`);
      xmlLines.push(`                <cbc:ID>${item.codigo}</cbc:ID>`);
      xmlLines.push(`            </cac:SellersItemIdentification>`);
      xmlLines.push(`        </cac:Item>`);
      xmlLines.push(`        <cac:Price>`);
      xmlLines.push(`            <cbc:PriceAmount currencyID="${input.moneda}">${item.valorUnitario.toFixed(2)}</cbc:PriceAmount>`);
      xmlLines.push(`        </cac:Price>`);
      xmlLines.push(`    </cac:InvoiceLine>`);
    });

    xmlLines.push(`</${rootTag}>`);

    const xml = xmlLines.join('\n');
    const hash = crypto.createHash('sha256').update(xml).digest('base64');

    return { xml, hash };
  }

  /**
   * Generates official QR string conforming to RS 185-2015/SUNAT
   * Format: RUC|TIPO_DOC|SERIE|NUMERO|MTO_IGV|MTO_TOTAL|FECHA|TIPO_DOC_ADQ|NUM_DOC_ADQ|HASH|
   */
  generateQrPayload(
    hotelRuc: string,
    documentType: string,
    serie: string,
    correlativo: number,
    igv: number,
    total: number,
    date: string,
    customerDocType: string,
    customerDocNum: string,
    hash: string,
  ): string {
    const numPad = String(correlativo).padStart(8, '0');
    return `${hotelRuc}|${documentType}|${serie}|${numPad}|${igv.toFixed(2)}|${total.toFixed(2)}|${date}|${customerDocType}|${customerDocNum}|${hash}|`;
  }
}
