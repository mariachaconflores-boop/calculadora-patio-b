// ─────────────────────────────────────────────────────────────────────────────
// Calculadora de Patio — Lógica de Cálculos v5
// MercadoLibre Operations
// Arquitectura por operación: cada SiteType activo tiene su propia capacidad,
// vehículos y curva horaria. Los resultados se agregan para la nave.
// ─────────────────────────────────────────────────────────────────────────────

export type SiteType = 'FULL' | 'RC' | 'XD' | 'SVC';

export const SITE_LABELS: Record<SiteType, string> = {
  FULL: 'Full',
  RC: 'Receiving',
  XD: 'Crossdocking',
  SVC: 'Service Center',
};

// ── Países ────────────────────────────────────────────────────────────────────

export const COUNTRIES = [
  { code: 'MX', label: 'México',    flag: '🇲🇽', region: 'hispano' },
  { code: 'AR', label: 'Argentina', flag: '🇦🇷', region: 'hispano' },
  { code: 'CO', label: 'Colombia',  flag: '🇨🇴', region: 'hispano' },
  { code: 'UY', label: 'Uruguay',   flag: '🇺🇾', region: 'hispano' },
  { code: 'PY', label: 'Paraguay',  flag: '🇵🇾', region: 'hispano' },
  { code: 'CL', label: 'Chile',     flag: '🇨🇱', region: 'hispano' },
  { code: 'BR', label: 'Brasil',    flag: '🇧🇷', region: 'brasil'  },
] as const;

export type CountryCode = typeof COUNTRIES[number]['code'];

export function countryLabel(code: CountryCode): string {
  return COUNTRIES.find((c) => c.code === code)?.label ?? code;
}
export function countryFlag(code: CountryCode): string {
  return COUNTRIES.find((c) => c.code === code)?.flag ?? '';
}

// ── Presets de Curva Horaria ──────────────────────────────────────────────────
// Cada preset suma exactamente 100

export const CURVE_PRESETS = {
  uniforme: [0,0,0,0,0,0,10,10,10,10,10,10,10,10,10,10,0,0,0,0,0,0,0,0],
  manana:   [0,0,0,0,0,2,5,12,16,16,12,10,8,7,6,3,2,1,0,0,0,0,0,0],
  tarde:    [0,0,0,0,0,0,2,4,6,6,7,8,10,12,14,14,10,5,2,0,0,0,0,0],
  doblePico:[0,0,0,0,0,2,5,12,15,10,6,5,4,6,10,12,6,4,2,1,0,0,0,0],
} as const;

export type CurvePresetKey = keyof typeof CURVE_PRESETS;

export const CURVE_PRESET_LABELS: Record<CurvePresetKey, string> = {
  uniforme:  'Uniforme',
  manana:    'Concentrado mañana',
  tarde:     'Concentrado tarde',
  doblePico: 'Doble pico',
};

export const VEHICLE_TYPES = ['Moto', 'Carro', 'Van', 'Trailer', 'Bitrem', 'VUC'] as const;
export type VehicleTypeName = typeof VEHICLE_TYPES[number];

export type RiskLevel = 'sin_riesgo' | 'bajo' | 'moderado' | 'alto';

// ── Tiempos de doca por tipo de vehículo ─────────────────────────────────────

export interface VehicleDocaTimes {
  ibExt: number;   // min/vehículo doca inbound externa
  ibInt: number;   // min/vehículo doca inbound interna
  obExt: number;   // min/vehículo doca outbound externa
}

// ── Tiempos de patio por tipo de operación ────────────────────────────────────

export interface YardTimes {
  entradaEclusa: number;
  salidaEclusa: number;
  esperaExterna: number;
  esperaInterna: number;
  vehicleDocaTimes: Record<VehicleTypeName, VehicleDocaTimes>;
}

// ── Configuración por vehículo ────────────────────────────────────────────────

export interface VehicleConfig {
  name: VehicleTypeName;
  ibPercent: number;
  ibSIs: number;
  obPercent: number;
  obSIs: number;
}

// ── Capacidad por operación ───────────────────────────────────────────────────

export interface OpCapacity {
  capacidadeEstatica: number;
  doh: number;          // días de inventario (solo FULL / RC)
  percPeakDay: number;  // factor multiplicador (solo FULL / RC)
}

// ── Curvas horarias por operación ─────────────────────────────────────────────

export interface OpCurves {
  ib: number[];  // 24 valores, idealmente suma 100
  ob: number[];  // 24 valores, idealmente suma 100
}

// ── Inputs de nave finalista ──────────────────────────────────────────────────

export interface FacilityInputs {
  mode: 'supuestos' | 'masterplan';
  m2Sitio: number;
  eclusasDisp: number;
  docasExtIBDisp: number;
  docasExtOBDisp: number;
  docasIntIBDisp: number;
  docasIntOBDisp: number;
  vagasExtFretados: number;
  vagasIntCarretas: number;
  vagasExtCarretas: number;
  vagasADM: number;
}

// ── Inputs globales (v5: por operación) ───────────────────────────────────────

export interface Inputs {
  siteTypes: SiteType[];
  country: CountryCode;
  // Configuración por operación
  opCapacities: Partial<Record<SiteType, OpCapacity>>;
  opVehicles:   Partial<Record<SiteType, VehicleConfig[]>>;
  opCurves:     Partial<Record<SiteType, OpCurves>>;
  // Globales (comparten todos los sitios)
  horasOperativas: number;
  gnp: number;
  safetyFactor: number;      // buffer sobre el cálculo base (ej: 1.15 = +15%)
  timesFull: YardTimes;
  timesXD: YardTimes;
  timesSVC: YardTimes;
  facility: FacilityInputs;
}

// ── Resultados por operación ──────────────────────────────────────────────────

export interface VehicleResult {
  name: VehicleTypeName;
  vehiculosIB: number;
  vehiculosOB: number;
}

export interface HourlyEclusaRow {
  hour: number;
  vehicIBHour: number;
  vehicOBHour: number;
  totalVehicHour: number;
  eclusasNeeded: number;
}

export interface HourlyDocaRow {
  hour: number;
  byVehicle: Partial<Record<VehicleTypeName, number>>;
  total: number;
}

export interface HourlyCurveRow {
  hour: number;
  pctIB: number;
  pctOB: number;
  vehicIB: number;
  vehicOB: number;
}

export interface ResourceRow {
  recurso: string;
  disponible: number | string;
  necesario: number;
  necesarioAjustado: number;  // necesario × safetyFactor (redondeado arriba)
  utilizacion: number;         // % = necesario / disponible × 100 (sin buffer)
  risk: RiskLevel;
}

export interface OpResult {
  volumenPeakDay: number;
  vehicleResults: VehicleResult[];
  totalVehicIB: number;
  totalVehicOB: number;
  hourlyCurveRows: HourlyCurveRow[];
  times: YardTimes;
}

export interface Results {
  // Totales agregados
  volumenPeakDay: number;      // suma de todos los ops
  vehicleResults: VehicleResult[];
  totalVehicIB: number;
  totalVehicOB: number;
  hourlyEclusa: HourlyEclusaRow[];
  maxEclusas: number;
  hourlyDocasIB: HourlyDocaRow[];
  maxDocasIB: number;
  hourlyDocasOB: HourlyDocaRow[];
  maxDocasOB: number;
  hcTotal: number;
  resourceTable: ResourceRow[];
  // Por operación
  opResults: Partial<Record<SiteType, OpResult>>;
}

// ── Nivel de riesgo ───────────────────────────────────────────────────────────

export function riskLevel(disponible: number, necesario: number): RiskLevel {
  if (necesario <= 0) return 'sin_riesgo';
  const ratio = disponible / necesario;
  if (ratio >= 1.0) return 'sin_riesgo';
  if (ratio >= 0.9) return 'bajo';
  if (ratio >= 0.75) return 'moderado';
  return 'alto';
}

export const RISK_LABELS: Record<RiskLevel, string> = {
  sin_riesgo: 'Sin riesgo',
  bajo: 'Bajo',
  moderado: 'Moderado',
  alto: 'Alto',
};

export const RISK_COLORS: Record<RiskLevel, string> = {
  sin_riesgo: 'bg-green-100 text-green-700',
  bajo: 'bg-yellow-100 text-yellow-700',
  moderado: 'bg-orange-100 text-orange-700',
  alto: 'bg-red-100 text-red-700',
};

export const RISK_DOTS: Record<RiskLevel, string> = {
  sin_riesgo: 'bg-green-500',
  bajo: 'bg-yellow-400',
  moderado: 'bg-orange-400',
  alto: 'bg-red-500',
};

// ── Helper: tiempos para un SiteType ─────────────────────────────────────────

function getTimesForSiteType(st: SiteType, inputs: Pick<Inputs, 'timesFull' | 'timesXD' | 'timesSVC'>): YardTimes {
  if (st === 'FULL' || st === 'RC') return inputs.timesFull;
  if (st === 'XD') return inputs.timesXD;
  return inputs.timesSVC;
}

// ── Función principal de cálculo ──────────────────────────────────────────────

export function calcular(inputs: Inputs): Results {
  const {
    siteTypes, horasOperativas, gnp,
    opCapacities, opVehicles, opCurves,
    facility,
  } = inputs;

  const horasOp = Math.max(horasOperativas, 1);
  const sf = Math.max(inputs.safetyFactor ?? 1, 1);

  // ── Cálculo por operación ──────────────────────────────────────────────────
  const opResultsMap: Partial<Record<SiteType, OpResult>> = {};

  for (const st of siteTypes) {
    const cap = opCapacities[st] ?? DEFAULT_OP_CAPACITY[st];
    const vehicles = opVehicles[st] ?? DEFAULT_VEHICLES;
    const curves = opCurves[st] ?? { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] };
    const times = getTimesForSiteType(st, inputs);

    // Volumen Peak Day por operación
    let volumenPeakDay = 0;
    if (st === 'FULL' || st === 'RC') {
      volumenPeakDay = cap.doh > 0
        ? (cap.capacidadeEstatica / cap.doh) * cap.percPeakDay
        : cap.capacidadeEstatica * cap.percPeakDay;
    } else {
      volumenPeakDay = cap.capacidadeEstatica;
    }

    // Vehículos por operación
    const vehicleResults: VehicleResult[] = vehicles.map((v) => {
      const vehicIB = (v.ibSIs > 0 && v.ibPercent > 0)
        ? (volumenPeakDay * v.ibPercent / 100) / v.ibSIs : 0;
      const vehicOB = (v.obSIs > 0 && v.obPercent > 0)
        ? (volumenPeakDay * v.obPercent / 100) / v.obSIs : 0;
      return {
        name: v.name,
        vehiculosIB: Math.round(vehicIB * 10) / 10,
        vehiculosOB: Math.round(vehicOB * 10) / 10,
      };
    });

    const totalVehicIB = vehicleResults.reduce((s, v) => s + v.vehiculosIB, 0);
    const totalVehicOB = vehicleResults.reduce((s, v) => s + v.vehiculosOB, 0);

    // Curva horaria por operación
    const totalPctIB = curves.ib.reduce((s, v) => s + v, 0) || 100;
    const totalPctOB = curves.ob.reduce((s, v) => s + v, 0) || 100;

    const hourlyCurveRows: HourlyCurveRow[] = curves.ib.map((pctIB, hour) => {
      const pctOB = curves.ob[hour] ?? 0;
      const vehicIB = totalVehicIB * (pctIB / totalPctIB);
      const vehicOB = totalVehicOB * (pctOB / totalPctOB);
      return {
        hour,
        pctIB,
        pctOB,
        vehicIB: Math.round(vehicIB * 10) / 10,
        vehicOB: Math.round(vehicOB * 10) / 10,
      };
    });

    opResultsMap[st] = {
      volumenPeakDay: Math.round(volumenPeakDay),
      vehicleResults,
      totalVehicIB: Math.round(totalVehicIB * 10) / 10,
      totalVehicOB: Math.round(totalVehicOB * 10) / 10,
      hourlyCurveRows,
      times,
    };
  }

  // ── Agregados ──────────────────────────────────────────────────────────────

  const allOpResults = siteTypes
    .map((st) => opResultsMap[st])
    .filter((r): r is OpResult => !!r);

  const totalVolumenPeakDay = allOpResults.reduce((s, r) => s + r.volumenPeakDay, 0);

  // Vehículos totales por tipo (suma de todos los ops)
  const vehicleResults: VehicleResult[] = VEHICLE_TYPES.map((vName) => {
    let vehiculosIB = 0;
    let vehiculosOB = 0;
    for (const opRes of allOpResults) {
      const vr = opRes.vehicleResults.find((v) => v.name === vName);
      vehiculosIB += vr?.vehiculosIB ?? 0;
      vehiculosOB += vr?.vehiculosOB ?? 0;
    }
    return {
      name: vName,
      vehiculosIB: Math.round(vehiculosIB * 10) / 10,
      vehiculosOB: Math.round(vehiculosOB * 10) / 10,
    };
  });

  const totalVehicIB = vehicleResults.reduce((s, v) => s + v.vehiculosIB, 0);
  const totalVehicOB = vehicleResults.reduce((s, v) => s + v.vehiculosOB, 0);

  // Éclusas hora a hora (suma de todos los ops, cada uno con sus propios tiempos)
  const hourlyEclusa: HourlyEclusaRow[] = Array.from({ length: 24 }, (_, hour) => {
    let vehicIBHour = 0;
    let vehicOBHour = 0;
    let eclusasNeeded = 0;
    for (const opRes of allOpResults) {
      const row = opRes.hourlyCurveRows[hour];
      vehicIBHour += row.vehicIB;
      vehicOBHour += row.vehicOB;
      eclusasNeeded +=
        (opRes.times.entradaEclusa > 0 ? row.vehicIB * opRes.times.entradaEclusa / 60 : 0) +
        (opRes.times.salidaEclusa > 0  ? row.vehicOB * opRes.times.salidaEclusa  / 60 : 0);
    }
    return {
      hour,
      vehicIBHour: Math.round(vehicIBHour * 10) / 10,
      vehicOBHour: Math.round(vehicOBHour * 10) / 10,
      totalVehicHour: Math.round((vehicIBHour + vehicOBHour) * 10) / 10,
      eclusasNeeded: Math.round(eclusasNeeded * 10) / 10,
    };
  });

  const maxEclusas = Math.ceil(Math.max(...hourlyEclusa.map((r) => r.eclusasNeeded)));

  // Docas IB hora a hora (suma de todos los ops)
  const hourlyDocasIB: HourlyDocaRow[] = Array.from({ length: 24 }, (_, hour) => {
    const byVehicle: Partial<Record<VehicleTypeName, number>> = {};
    let total = 0;
    for (const opRes of allOpResults) {
      const curveRow = opRes.hourlyCurveRows[hour];
      for (const vResult of opRes.vehicleResults) {
        const vehicHour = opRes.totalVehicIB > 0
          ? curveRow.vehicIB * (vResult.vehiculosIB / opRes.totalVehicIB) : 0;
        const docaTimes = opRes.times.vehicleDocaTimes[vResult.name];
        const docas = docaTimes && docaTimes.ibExt > 0 ? vehicHour * docaTimes.ibExt / 60 : 0;
        byVehicle[vResult.name] = Math.round(((byVehicle[vResult.name] ?? 0) + docas) * 10) / 10;
        total += docas;
      }
    }
    return { hour, byVehicle, total: Math.round(total * 10) / 10 };
  });

  const maxDocasIB = Math.ceil(Math.max(...hourlyDocasIB.map((r) => r.total)));

  // Docas OB hora a hora (suma de todos los ops)
  const hourlyDocasOB: HourlyDocaRow[] = Array.from({ length: 24 }, (_, hour) => {
    const byVehicle: Partial<Record<VehicleTypeName, number>> = {};
    let total = 0;
    for (const opRes of allOpResults) {
      const curveRow = opRes.hourlyCurveRows[hour];
      for (const vResult of opRes.vehicleResults) {
        const vehicHour = opRes.totalVehicOB > 0
          ? curveRow.vehicOB * (vResult.vehiculosOB / opRes.totalVehicOB) : 0;
        const docaTimes = opRes.times.vehicleDocaTimes[vResult.name];
        const docas = docaTimes && docaTimes.obExt > 0 ? vehicHour * docaTimes.obExt / 60 : 0;
        byVehicle[vResult.name] = Math.round(((byVehicle[vResult.name] ?? 0) + docas) * 10) / 10;
        total += docas;
      }
    }
    return { hour, byVehicle, total: Math.round(total * 10) / 10 };
  });

  const maxDocasOB = Math.ceil(Math.max(...hourlyDocasOB.map((r) => r.total)));

  // HC total (todos los ops)
  const hcTotal = gnp > 0 ? Math.round(totalVolumenPeakDay / gnp / horasOp) : 0;

  // ── Disponibilidad de nave ─────────────────────────────────────────────────
  let docasExtIBDisp = facility.docasExtIBDisp;
  let docasExtOBDisp = facility.docasExtOBDisp;
  let docasIntIBDisp = facility.docasIntIBDisp;

  if (facility.mode === 'supuestos' && facility.m2Sitio > 0) {
    docasIntIBDisp = Math.floor(facility.m2Sitio / 545);
    docasExtIBDisp = Math.floor(facility.m2Sitio / 500);
    docasExtOBDisp = Math.floor(facility.m2Sitio / 500);
  }

  // ── Estacionamientos necesarios (suma de ops, cada uno con sus tiempos) ────
  let vagasExtFretNeeded = 0;
  let vagasIntCarrNeeded = 0;
  let vagasExtCarrNeeded = 0;
  for (const opRes of allOpResults) {
    vagasExtFretNeeded += Math.round(opRes.totalVehicIB / horasOp * opRes.times.esperaExterna / 60);
    vagasIntCarrNeeded += Math.round(opRes.totalVehicIB / horasOp * opRes.times.esperaInterna / 60);
    vagasExtCarrNeeded += Math.round(opRes.totalVehicOB / horasOp * opRes.times.esperaExterna / 60);
  }

  // ── Helper buildRow ────────────────────────────────────────────────────────
  const buildRow = (
    recurso: string,
    disponible: number | string,
    necesario: number,
    forceRisk?: RiskLevel,
  ): ResourceRow => {
    const dispNum = typeof disponible === 'number' ? disponible : 0;
    const necesarioAjustado = Math.ceil(necesario * sf);
    const utilizacion =
      dispNum > 0 && necesario > 0
        ? Math.round((necesario / dispNum) * 1000) / 10
        : 0;
    const risk =
      forceRisk ??
      (typeof disponible === 'number'
        ? riskLevel(dispNum, necesarioAjustado)
        : 'sin_riesgo');
    return { recurso, disponible, necesario, necesarioAjustado, utilizacion, risk };
  };

  // ── Tabla de riesgo ───────────────────────────────────────────────────────
  const resourceTable: ResourceRow[] = [
    buildRow('Éclusas', facility.eclusasDisp, maxEclusas),
    buildRow(
      'Estacionamientos — Vagas Fretados (ext.)',
      facility.vagasExtFretados > 0 ? facility.vagasExtFretados : 'No definido',
      vagasExtFretNeeded,
      facility.vagasExtFretados > 0 ? undefined : 'sin_riesgo',
    ),
    buildRow('Estacionamientos — Vagas Internos Carretas', facility.vagasIntCarretas, vagasIntCarrNeeded),
    buildRow('Estacionamientos — Vagas Externos Carretas', facility.vagasExtCarretas, vagasExtCarrNeeded),
    buildRow('Estacionamientos — Vagas ADM', facility.vagasADM, Math.round(hcTotal * 0.05)),
    buildRow('Docas Externas Inbound',  docasExtIBDisp, maxDocasIB),
    buildRow('Docas Externas Outbound', docasExtOBDisp, maxDocasOB),
    buildRow('Docas Internas Inbound',  docasIntIBDisp, Math.ceil(maxDocasIB * 0.25)),
  ];

  return {
    volumenPeakDay: Math.round(totalVolumenPeakDay),
    vehicleResults,
    totalVehicIB: Math.round(totalVehicIB * 10) / 10,
    totalVehicOB: Math.round(totalVehicOB * 10) / 10,
    hourlyEclusa,
    maxEclusas,
    hourlyDocasIB,
    maxDocasIB,
    hourlyDocasOB,
    maxDocasOB,
    hcTotal,
    resourceTable,
    opResults: opResultsMap,
  };
}

// ── Health Check (calidad del análisis) ──────────────────────────────────────

export interface HealthItem {
  label: string;
  ok: boolean;
  detail: string;
}

export function getHealthChecks(inputs: Inputs, results: Results): HealthItem[] {
  const { siteTypes, opVehicles, opCurves, opCapacities } = inputs;

  // Chequeos por op: IB/OB distribuciones y curvas
  const ibTotals   = siteTypes.map((st) => (opVehicles[st] ?? DEFAULT_VEHICLES).reduce((s, v) => s + v.ibPercent, 0));
  const obTotals   = siteTypes.map((st) => (opVehicles[st] ?? DEFAULT_VEHICLES).reduce((s, v) => s + v.obPercent, 0));
  const ibCurveTots = siteTypes.map((st) => (opCurves[st]?.ib ?? DEFAULT_HOURLY_CURVE).reduce((s, v) => s + v, 0));
  const obCurveTots = siteTypes.map((st) => (opCurves[st]?.ob ?? DEFAULT_HOURLY_CURVE).reduce((s, v) => s + v, 0));

  const ibOk   = ibTotals.every((t) => t === 100);
  const obOk   = obTotals.every((t) => t === 0 || t === 100);
  const ibCurveOk = ibCurveTots.every((t) => Math.abs(t - 100) < 0.5);
  const obCurveOk = obCurveTots.every((t) => Math.abs(t - 100) < 0.5);

  const ibDetail = siteTypes.map((st, i) => `${st}: ${ibTotals[i]}%`).join(' | ');
  const obDetail = siteTypes.map((st, i) => `${st}: ${obTotals[i]}%`).join(' | ');
  const ibCurveDetail = siteTypes.map((st, i) => `${st}: ${ibCurveTots[i].toFixed(1)}%`).join(' | ');
  const obCurveDetail = siteTypes.map((st, i) => `${st}: ${obCurveTots[i].toFixed(1)}%`).join(' | ');

  // DOH: aplica solo a FULL y RC
  const fullRcOps = siteTypes.filter((st) => st === 'FULL' || st === 'RC');
  const dohOk = fullRcOps.length === 0 || fullRcOps.every((st) => (opCapacities[st]?.doh ?? 0) > 0);
  const dohDetail = fullRcOps.length === 0
    ? 'No aplica'
    : fullRcOps.map((st) => `${st}: DOH=${opCapacities[st]?.doh ?? 0} días`).join(' | ');

  return [
    {
      label: 'País seleccionado',
      ok: !!inputs.country,
      detail: inputs.country ? `${countryFlag(inputs.country)} ${countryLabel(inputs.country)}` : 'Sin definir',
    },
    {
      label: siteTypes.length > 1 ? 'Distribución vehículos IB = 100% (todas las ops)' : 'Distribución vehículos IB = 100%',
      ok: ibOk,
      detail: `${ibDetail}${!ibOk ? ' ⚠️ deben ser 100%' : ''}`,
    },
    {
      label: siteTypes.length > 1 ? 'Distribución vehículos OB = 0% ó 100% (todas las ops)' : 'Distribución vehículos OB = 0% ó 100%',
      ok: obOk,
      detail: `${obDetail}${!obOk ? ' ⚠️ deben ser 0% ó 100%' : ''}`,
    },
    {
      label: siteTypes.length > 1 ? 'Curva horaria IB suma 100% (todas las ops)' : 'Curva horaria IB suma 100%',
      ok: ibCurveOk,
      detail: ibCurveDetail,
    },
    {
      label: siteTypes.length > 1 ? 'Curva horaria OB suma 100% (todas las ops)' : 'Curva horaria OB suma 100%',
      ok: obCurveOk,
      detail: obCurveDetail,
    },
    {
      label: 'Volumen Peak Day definido',
      ok: results.volumenPeakDay > 0,
      detail: `${results.volumenPeakDay.toLocaleString('es-MX')} shipments`,
    },
    {
      label: 'GNP configurado',
      ok: inputs.gnp > 0,
      detail: `${inputs.gnp} ship/H.h`,
    },
    {
      label: 'Horas operativas definidas',
      ok: inputs.horasOperativas > 0,
      detail: `${inputs.horasOperativas}h por turno`,
    },
    {
      label: 'DOH definido (Full / Receiving)',
      ok: dohOk,
      detail: dohDetail,
    },
    {
      label: 'Buffer de seguridad en rango recomendado',
      ok: inputs.safetyFactor >= 1.05 && inputs.safetyFactor <= 1.3,
      detail: `×${inputs.safetyFactor.toFixed(2)} — recomendado entre 1.05 y 1.30`,
    },
  ];
}

// ── Valores por defecto ───────────────────────────────────────────────────────

const DEFAULT_VEHICLE_DOCA_TIMES: Record<VehicleTypeName, VehicleDocaTimes> = {
  Moto:    { ibExt: 10,  ibInt: 20,  obExt: 10  },
  Carro:   { ibExt: 20,  ibInt: 40,  obExt: 20  },
  Van:     { ibExt: 45,  ibInt: 100, obExt: 78  },
  Trailer: { ibExt: 45,  ibInt: 100, obExt: 78  },
  Bitrem:  { ibExt: 60,  ibInt: 120, obExt: 90  },
  VUC:     { ibExt: 30,  ibInt: 60,  obExt: 30  },
};

export const DEFAULT_YARD_TIMES: YardTimes = {
  entradaEclusa: 1,
  salidaEclusa: 1,
  esperaExterna: 5,
  esperaInterna: 15,
  vehicleDocaTimes: DEFAULT_VEHICLE_DOCA_TIMES,
};

export const DEFAULT_XD_TIMES: YardTimes = {
  entradaEclusa: 1,
  salidaEclusa: 1,
  esperaExterna: 5,
  esperaInterna: 10,
  vehicleDocaTimes: {
    Moto:    { ibExt: 10, ibInt: 20, obExt: 10 },
    Carro:   { ibExt: 20, ibInt: 40, obExt: 20 },
    Van:     { ibExt: 30, ibInt: 60, obExt: 30 },
    Trailer: { ibExt: 30, ibInt: 60, obExt: 30 },
    Bitrem:  { ibExt: 45, ibInt: 90, obExt: 45 },
    VUC:     { ibExt: 25, ibInt: 50, obExt: 25 },
  },
};

export const DEFAULT_SVC_TIMES: YardTimes = {
  entradaEclusa: 1,
  salidaEclusa: 1,
  esperaExterna: 6,
  esperaInterna: 20,
  vehicleDocaTimes: {
    Moto:    { ibExt: 15,  ibInt: 30,  obExt: 15  },
    Carro:   { ibExt: 25,  ibInt: 50,  obExt: 25  },
    Van:     { ibExt: 60,  ibInt: 120, obExt: 60  },
    Trailer: { ibExt: 60,  ibInt: 120, obExt: 60  },
    Bitrem:  { ibExt: 75,  ibInt: 150, obExt: 75  },
    VUC:     { ibExt: 40,  ibInt: 80,  obExt: 40  },
  },
};

export const DEFAULT_VEHICLES: VehicleConfig[] = [
  { name: 'Moto',    ibPercent: 0,  ibSIs: 5,    obPercent: 0,   obSIs: 5    },
  { name: 'Carro',   ibPercent: 0,  ibSIs: 15,   obPercent: 0,   obSIs: 15   },
  { name: 'Van',     ibPercent: 90, ibSIs: 1200, obPercent: 0,   obSIs: 800  },
  { name: 'Trailer', ibPercent: 10, ibSIs: 3042, obPercent: 100, obSIs: 2908 },
  { name: 'Bitrem',  ibPercent: 0,  ibSIs: 4000, obPercent: 0,   obSIs: 4000 },
  { name: 'VUC',     ibPercent: 0,  ibSIs: 500,  obPercent: 0,   obSIs: 500  },
];

export const DEFAULT_HOURLY_CURVE: number[] = [
  1, 1, 1, 1, 1, 2, 3, 5, 7, 8, 8, 7, 6, 7, 8, 8, 7, 6, 4, 3, 3, 2, 1, 0,
];

// Capacidades por defecto para cada tipo de operación
export const DEFAULT_OP_CAPACITY: Record<SiteType, OpCapacity> = {
  FULL: { capacidadeEstatica: 1200000, doh: 1,   percPeakDay: 1.45 },
  RC:   { capacidadeEstatica: 500000,  doh: 1,   percPeakDay: 1.45 },
  XD:   { capacidadeEstatica: 50000,   doh: 1,   percPeakDay: 1.0  },
  SVC:  { capacidadeEstatica: 30000,   doh: 1,   percPeakDay: 1.0  },
};

// Curvas por defecto para cada tipo de operación
const DEFAULT_OP_CURVES: Record<SiteType, OpCurves> = {
  FULL: { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] },
  RC:   { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] },
  XD:   { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] },
  SVC:  { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] },
};

export const DEFAULT_INPUTS: Inputs = {
  siteTypes: ['FULL'],
  country: 'MX',
  opCapacities: {
    FULL: { ...DEFAULT_OP_CAPACITY.FULL },
    RC:   { ...DEFAULT_OP_CAPACITY.RC   },
    XD:   { ...DEFAULT_OP_CAPACITY.XD   },
    SVC:  { ...DEFAULT_OP_CAPACITY.SVC  },
  },
  opVehicles: {
    FULL: DEFAULT_VEHICLES.map((v) => ({ ...v })),
    RC:   DEFAULT_VEHICLES.map((v) => ({ ...v })),
    XD:   DEFAULT_VEHICLES.map((v) => ({ ...v })),
    SVC:  DEFAULT_VEHICLES.map((v) => ({ ...v })),
  },
  opCurves: {
    FULL: { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] },
    RC:   { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] },
    XD:   { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] },
    SVC:  { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] },
  },
  horasOperativas: 7.7,
  gnp: 79,
  safetyFactor: 1.15,
  timesFull: DEFAULT_YARD_TIMES,
  timesXD: DEFAULT_XD_TIMES,
  timesSVC: DEFAULT_SVC_TIMES,
  facility: {
    mode: 'supuestos',
    m2Sitio: 45000,
    eclusasDisp: 2,
    docasExtIBDisp: 56,
    docasExtOBDisp: 56,
    docasIntIBDisp: 15,
    docasIntOBDisp: 0,
    vagasExtFretados: 324,
    vagasIntCarretas: 19,
    vagasExtCarretas: 41,
    vagasADM: 300,
  },
};
