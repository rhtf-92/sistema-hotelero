'use client';

import React, { useState, useMemo } from 'react';
import {
  ScrollText,
  Search,
  RefreshCw,
  FileCode2,
  ChevronLeft,
  ChevronRight,
  Eye,
} from 'lucide-react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Modal } from '../ui/modal';
import { AuditLogDto, PaginatedAuditDto } from '../../lib/iam-api';

interface AuditTabProps {
  auditData: PaginatedAuditDto | null;
  loading: boolean;
  onRefresh: (page?: number, entity?: string, action?: string) => void;
}

export function AuditTab({ auditData, loading, onRefresh }: AuditTabProps) {
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLogDto | null>(null);

  const logs = auditData?.items || [];
  const currentPage = auditData?.page || 1;
  const totalPages = auditData?.totalPages || 1;
  const totalItems = auditData?.total || 0;

  // Memoized Filtered logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const matchesSearch =
        (log.userEmail && log.userEmail.toLowerCase().includes(search.toLowerCase())) ||
        (log.userName && log.userName.toLowerCase().includes(search.toLowerCase())) ||
        (log.action && log.action.toLowerCase().includes(search.toLowerCase())) ||
        (log.entity && log.entity.toLowerCase().includes(search.toLowerCase())) ||
        (log.ipAddress && log.ipAddress.includes(search));

      return matchesSearch;
    });
  }, [logs, search]);

  const getActionBadgeVariant = (action: string) => {
    const act = action.toUpperCase();
    if (act.includes('CREATE')) return 'success';
    if (act.includes('UPDATE') || act.includes('STATUS')) return 'warning';
    if (act.includes('DELETE')) return 'destructive';
    if (act.includes('LOGIN')) return 'info';
    return 'default';
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleString('es-PE', {
        dateStyle: 'medium',
        timeStyle: 'medium',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Filter Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por usuario, IP, acción o entidad..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 text-xs h-10 bg-card border-border/80"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Entity Filter */}
          <select
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              onRefresh(1, e.target.value, actionFilter);
            }}
            className="h-10 px-3 text-xs rounded-lg border border-border/80 bg-card text-foreground"
          >
            <option value="">Todas las Entidades</option>
            <option value="GlobalUser">Usuarios (GlobalUser)</option>
            <option value="UserProfile">Perfiles (UserProfile)</option>
            <option value="Role">Roles (Role)</option>
            <option value="Permission">Permisos (Permission)</option>
            <option value="Authentication">Autenticación (Auth)</option>
          </select>

          {/* Action Filter */}
          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              onRefresh(1, entityFilter, e.target.value);
            }}
            className="h-10 px-3 text-xs rounded-lg border border-border/80 bg-card text-foreground"
          >
            <option value="">Todas las Acciones</option>
            <option value="CREATE">CREATE</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
            <option value="LOGIN">LOGIN</option>
            <option value="STATUS_CHANGE">STATUS_CHANGE</option>
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onRefresh(currentPage, entityFilter, actionFilter)}
            disabled={loading}
            className="h-10 text-xs px-3 gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refrescar</span>
          </Button>
        </div>
      </div>

      {/* Audit Log Table */}
      <Card className="border-border/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border/80 bg-muted/40 text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                <th className="py-3 px-4">Fecha & Hora</th>
                <th className="py-3 px-4">Actor (Usuario)</th>
                <th className="py-3 px-4">Acción Realizada</th>
                <th className="py-3 px-4">Entidad Afectada</th>
                <th className="py-3 px-4">Dirección IP</th>
                <th className="py-3 px-4 text-right">Detalles</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 text-xs">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-purple-500 mb-2" />
                    Cargando trazas de auditoría...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    <ScrollText className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                    No hay registros de auditoría que coincidan con la búsqueda.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-4 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                      {formatDate(log.createdAt)}
                    </td>

                    <td className="py-3 px-4">
                      <div>
                        <strong className="text-foreground block font-bold">
                          {log.userName || 'Sistema / Anónimo'}
                        </strong>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {log.userEmail || 'system@core'}
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <Badge
                        variant={getActionBadgeVariant(log.action)}
                        className="text-[10px] font-mono font-bold"
                      >
                        {log.action}
                      </Badge>
                    </td>

                    <td className="py-3 px-4">
                      <div>
                        <span className="font-medium text-foreground block">{log.entity}</span>
                        {log.entityId && (
                          <span className="text-[10px] text-muted-foreground font-mono truncate max-w-[140px] block">
                            ID: {log.entityId}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-4 font-mono text-[11px] text-muted-foreground">
                      {log.ipAddress || '127.0.0.1'}
                    </td>

                    <td className="py-3 px-4 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedLog(log)}
                        className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Ver Payload</span>
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="p-4 bg-muted/20 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <span className="text-muted-foreground">
            Total de eventos: <strong>{totalItems}</strong> · Página <strong>{currentPage}</strong> de{' '}
            <strong>{totalPages}</strong>
          </span>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onRefresh(currentPage - 1, entityFilter, actionFilter)}
              disabled={currentPage <= 1 || loading}
              className="h-8 px-2.5 text-xs gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Anterior</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => onRefresh(currentPage + 1, entityFilter, actionFilter)}
              disabled={currentPage >= totalPages || loading}
              className="h-8 px-2.5 text-xs gap-1"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </Card>

      {/* --------------------------------------------------------------------- */}
      {/* Modal: Ver Payload JSON */}
      {/* --------------------------------------------------------------------- */}
      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={`Evento de Auditoría: ${selectedLog?.action}`}
        description={`Entidad: ${selectedLog?.entity} · ${selectedLog?.createdAt ? formatDate(selectedLog.createdAt) : ''}`}
        maxWidth="lg"
      >
        {selectedLog && (
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-muted/40 text-xs">
              <div>
                <span className="text-muted-foreground block text-[10px]">Usuario Ejecutor:</span>
                <strong className="text-foreground">{selectedLog.userName || 'Sistema'}</strong>
                <span className="block text-[11px] font-mono text-muted-foreground">{selectedLog.userEmail}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[10px]">IP Origen:</span>
                <strong className="font-mono text-foreground">{selectedLog.ipAddress || '127.0.0.1'}</strong>
              </div>
            </div>

            <div>
              <span className="text-[11px] font-bold text-muted-foreground block mb-1 flex items-center gap-1.5">
                <FileCode2 className="w-3.5 h-3.5 text-purple-500" />
                Detalles del Evento (Payload JSON)
              </span>
              <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto max-h-60 border border-border/80">
                {JSON.stringify(selectedLog.details, null, 2) || '{}'}
              </pre>
            </div>

            <div className="flex justify-end pt-2">
              <Button variant="outline" onClick={() => setSelectedLog(null)}>
                Cerrar
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
