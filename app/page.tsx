"use client";

import { useState, useMemo, useCallback, createContext, useContext } from "react";
import {
  calcular, DEFAULT_INPUTS, DEFAULT_OP_CAPACITY, DEFAULT_VEHICLES, DEFAULT_HOURLY_CURVE,
  SITE_LABELS, RISK_LABELS, RISK_COLORS, RISK_DOTS,
  VEHICLE_TYPES, COUNTRIES, countryLabel, countryFlag,
  CURVE_PRESETS, CURVE_PRESET_LABELS,
  getHealthChecks,
  type Inputs, type SiteType, type YardTimes, type VehicleTypeName, type CountryCode,
  type CurvePresetKey, type Results, type VehicleResult, type OpResult,
} from "@/lib/calculations";
import {
  BarChart, Bar, LabelList, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, ReferenceLine,
} from "recharts";
import { TRANSLATIONS, type Lang } from "@/lib/i18n";

// ─────────────────────────────────────────────────────────────────────────────
// Internacionalización
// ─────────────────────────────────────────────────────────────────────────────
const LangContext = createContext<Lang>('es');
function useT() { return TRANSLATIONS[useContext(LangContext)]; }

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function clamp(v: number, min = 0, max = 99_999_999) {
  return Math.min(Math.max(isNaN(v) ? min : v, min), max);
}
function pf(s: string) { return parseFloat(s); }

function utilizBadge(pct: number): string {
  if (pct === 0) return 'bg-gray-100 text-gray-400';
  if (pct <= 70)  return 'bg-green-100 text-green-700';
  if (pct <= 85)  return 'bg-yellow-100 text-yellow-700';
  if (pct <= 95)  return 'bg-orange-100 text-orange-700';
  return 'bg-red-100 text-red-700';
}

// ─────────────────────────────────────────────────────────────────────────────
// UI primitives
// ─────────────────────────────────────────────────────────────────────────────
function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-white rounded-2xl shadow-sm border border-gray-100 p-5 ${className}`}>{children}</div>;
}

function STitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-bold text-gray-800 mb-4">{children}</h2>;
}

function Tip({ text }: { text: string }) {
  return (
    <span className="relative group inline-flex items-center ml-1 align-middle">
      <span className="w-4 h-4 rounded-full bg-gray-100 text-gray-400 text-[10px] flex items-center justify-center cursor-help hover:bg-blue-100 hover:text-blue-600 transition-colors select-none">ℹ</span>
      <span className="pointer-events-none absolute left-5 top-0 z-30 hidden group-hover:block w-60 bg-gray-800 text-white text-xs rounded-lg px-3 py-2 shadow-xl leading-relaxed">
        {text}
      </span>
    </span>
  );
}

function NumInput({ label, value, unit, min = 0, max = 9999999, step = 1, tip, onChange }: {
  label: string; value: number; unit?: string; min?: number; max?: number; step?: number;
  tip?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <label className="flex items-center text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">
        {label}
        {tip && <Tip text={tip} />}
      </label>
      <div className="flex items-center gap-2">
        <input type="number" min={min} max={max} step={step} value={value}
          onChange={(e) => onChange(clamp(pf(e.target.value), min, max))}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-200"
          aria-label={label}
        />
        {unit && <span className="text-xs text-gray-400 whitespace-nowrap">{unit}</span>}
      </div>
    </div>
  );
}

function KpiCard({ label, value, sub, color = "blue" }: {
  label: string; value: string | number; sub?: string;
  color?: "blue" | "green" | "yellow" | "red" | "gray";
}) {
  const c = {
    blue:   "bg-blue-50 border-blue-100 text-blue-700",
    green:  "bg-green-50 border-green-100 text-green-700",
    yellow: "bg-yellow-50 border-yellow-100 text-yellow-700",
    red:    "bg-red-50 border-red-100 text-red-700",
    gray:   "bg-gray-50 border-gray-100 text-gray-600",
  }[color];
  return (
    <div className={`rounded-xl border p-4 ${c}`}>
      <p className="text-xs font-semibold uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {sub && <p className="mt-0.5 text-xs opacity-60">{sub}</p>}
    </div>
  );
}

// ── Selector de operación (para tabs con per-op data) ─────────────────────────
function OpSelector({ siteTypes, selected, onChange }: {
  siteTypes: SiteType[];
  selected: SiteType;
  onChange: (st: SiteType) => void;
}) {
  const t = useT();
  if (siteTypes.length <= 1) return null;
  const OP_COLORS: Record<SiteType, string> = {
    FULL: 'border-blue-500 bg-blue-50 text-blue-700',
    RC:   'border-green-500 bg-green-50 text-green-700',
    XD:   'border-purple-500 bg-purple-50 text-purple-700',
    SVC:  'border-teal-500 bg-teal-50 text-teal-700',
  };
  return (
    <div className="flex gap-2 mb-4 flex-wrap">
      {siteTypes.map((st) => (
        <button key={st} onClick={() => onChange(st)}
          className={`rounded-lg border-2 px-3 py-1.5 text-xs font-semibold transition-all ${
            selected === st ? OP_COLORS[st] : 'border-gray-200 text-gray-500 hover:border-gray-300'
          }`}>
          {t.siteLabels[st]}
        </button>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Estudios — modelo y persistencia
// ─────────────────────────────────────────────────────────────────────────────
interface Study {
  id: string;
  savedAt: string;
  studyName: string;
  country: CountryCode;
  siteTypes: SiteType[];
  facilityMode: 'supuestos' | 'masterplan';
  validated: boolean;
  volumenPeakDay: number;
  maxEclusas: number;
  maxDocasIB: number;
  maxDocasOB: number;
  safetyFactor: number;
  healthScore: number;
  savedInputs: Inputs;
}

const STORAGE_KEY = 'meli-calc-patio-estudios-v2';

function useStudies() {
  const [studies, setStudies] = useState<Study[]>(() => {
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      return raw ? (JSON.parse(raw) as Study[]) : [];
    } catch { return []; }
  });

  const persist = useCallback((next: Study[]) => {
    setStudies(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch {}
  }, []);

  const addStudy = useCallback((inputs: Inputs, results: Results, studyName: string) => {
    const checks = getHealthChecks(inputs, results);
    const healthScore = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);
    const study: Study = {
      id: crypto.randomUUID(),
      savedAt: new Date().toISOString(),
      studyName: studyName.trim() || `Estudio ${new Date().toLocaleDateString('es-MX')}`,
      country: inputs.country,
      siteTypes: [...inputs.siteTypes],
      facilityMode: inputs.facility.mode,
      validated: false,
      volumenPeakDay: results.volumenPeakDay,
      maxEclusas: results.maxEclusas,
      maxDocasIB: results.maxDocasIB,
      maxDocasOB: results.maxDocasOB,
      safetyFactor: inputs.safetyFactor,
      healthScore,
      savedInputs: inputs,
    };
    persist([...studies, study]);
  }, [studies, persist]);

  const toggleValidated = useCallback((id: string) => {
    persist(studies.map((s) => s.id === id ? { ...s, validated: !s.validated } : s));
  }, [studies, persist]);

  const deleteStudy = useCallback((id: string) => {
    persist(studies.filter((s) => s.id !== id));
  }, [studies, persist]);

  return { studies, addStudy, toggleValidated, deleteStudy };
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: Configuración
// ─────────────────────────────────────────────────────────────────────────────
const ALL_SITE_TYPES: SiteType[] = ['FULL', 'RC', 'XD', 'SVC'];

const OP_ACCENT: Record<SiteType, string> = {
  FULL: 'border-blue-200 bg-blue-50/60',
  RC:   'border-green-200 bg-green-50/60',
  XD:   'border-purple-200 bg-purple-50/60',
  SVC:  'border-teal-200 bg-teal-50/60',
};

function TabConfig({ inputs, setInputs, results }: {
  inputs: Inputs;
  setInputs: (fn: (p: Inputs) => Inputs) => void;
  results: ReturnType<typeof calcular>;
}) {
  const t = useT();
  const lang = useContext(LangContext);
  const SL = t.siteLabels;
  const toggleSite = (st: SiteType) => {
    setInputs((p) => {
      const next = p.siteTypes.includes(st)
        ? p.siteTypes.filter((s) => s !== st)
        : [...p.siteTypes, st];
      return next.length === 0 ? p : { ...p, siteTypes: next };
    });
  };

  const updOpCap = (st: SiteType, key: string, val: number) =>
    setInputs((p) => ({
      ...p,
      opCapacities: {
        ...p.opCapacities,
        [st]: { ...(p.opCapacities[st] ?? DEFAULT_OP_CAPACITY[st]), [key]: val },
      },
    }));

  const upd = (key: keyof Inputs, val: number) =>
    setInputs((p) => ({ ...p, [key]: val }));

  return (
    <div className="space-y-6">
      {/* Tipo de operación + país */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <STitle>{t.config.tipoOperacion}</STitle>
          <div className="grid grid-cols-2 gap-3 mb-4">
            {ALL_SITE_TYPES.map((st) => (
              <button key={st} onClick={() => toggleSite(st)}
                className={`rounded-xl border-2 px-4 py-3 text-sm font-semibold text-left transition-all ${
                  inputs.siteTypes.includes(st)
                    ? "border-blue-500 bg-blue-50 text-blue-700"
                    : "border-gray-200 text-gray-500 hover:border-gray-300"
                }`}>
                {inputs.siteTypes.includes(st) ? "✅ " : ""}{SL[st]}
              </button>
            ))}
          </div>
          {inputs.siteTypes.length > 1 && (
            <p className="text-xs text-blue-600 bg-blue-50 rounded-lg px-3 py-2">
              🔀 {lang === 'es'
                ? 'Operación híbrida — cada tipo tiene su propia capacidad, vehículos y curva horaria.'
                : 'Operação híbrida — cada tipo tem sua própria capacidade, veículos e curva horária.'}
            </p>
          )}
        </Card>

        <Card>
          <STitle>🌎 {t.config.pais}</STitle>
          <div className="grid grid-cols-4 gap-2 mb-2">
            {COUNTRIES.filter((c) => c.region === 'hispano').map((c) => (
              <button key={c.code} onClick={() => setInputs((p) => ({ ...p, country: c.code as CountryCode }))}
                className={`rounded-xl border-2 px-2 py-2.5 text-xs font-semibold text-center transition-all ${
                  inputs.country === c.code
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : 'border-gray-200 text-gray-500 hover:border-gray-300'
                }`}>
                <div className="text-xl mb-0.5">{c.flag}</div>
                {c.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2">
            {COUNTRIES.filter((c) => c.region === 'brasil').map((c) => (
              <button key={c.code} onClick={() => setInputs((p) => ({ ...p, country: c.code as CountryCode }))}
                className={`rounded-xl border-2 px-4 py-3 text-sm font-semibold text-left transition-all ${
                  inputs.country === c.code
                    ? 'border-green-500 bg-green-50 text-green-700'
                    : 'border-gray-200 text-gray-500 hover:border-gray-300'
                }`}>
                <span className="text-xl mr-2">{c.flag}</span>{c.label}
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Capacidad por operación */}
      <div className={`grid grid-cols-1 ${inputs.siteTypes.length > 1 ? 'md:grid-cols-2' : ''} gap-6`}>
        {inputs.siteTypes.map((st) => {
          const cap = inputs.opCapacities[st] ?? DEFAULT_OP_CAPACITY[st];
          const isFull = st === 'FULL' || st === 'RC';
          const opResult = results.opResults[st];
          return (
            <Card key={st} className={`border-2 ${OP_ACCENT[st]}`}>
              <STitle>📦 {t.config.capacidadEstatica} — {SL[st]}</STitle>
              <div className="space-y-3">
                <NumInput
                  label={isFull ? t.config.capacidadEstatica : t.config.volumenDiario}
                  value={cap.capacidadeEstatica}
                  unit={isFull
                    ? (lang === 'es' ? 'shipments/año' : 'embarques/ano')
                    : (lang === 'es' ? 'shipments/día' : 'embarques/dia')}
                  step={isFull ? 10000 : 1000}
                  tip={isFull
                    ? (lang === 'es' ? 'Total de shipments que el sitio puede procesar en un año según su diseño.' : 'Total de embarques que o site pode processar em um ano segundo seu design.')
                    : (lang === 'es' ? 'Para XD y SVC ingresa directamente el volumen del día pico.' : 'Para XD e SVC, insira diretamente o volume do dia pico.')}
                  onChange={(v) => updOpCap(st, 'capacidadeEstatica', v)}
                />
                {isFull ? (
                  <>
                    <NumInput label={`${t.config.doh} (DOH)`} value={cap.doh}
                      unit={lang === 'es' ? 'días' : 'dias'} min={1} max={365}
                      tip={t.config.dohTip}
                      onChange={(v) => updOpCap(st, 'doh', v)} />
                    <NumInput label={t.config.percPeakDay} value={cap.percPeakDay}
                      unit="ej: 1.45" min={1} max={5} step={0.01}
                      tip={t.config.percPeakDayTip}
                      onChange={(v) => updOpCap(st, 'percPeakDay', v)} />
                  </>
                ) : (
                  <div className="rounded-lg bg-white/80 border border-gray-200 px-3 py-2 text-xs text-gray-500">
                    {t.config.doh} y {t.config.percPeakDay}{lang === 'es' ? ' no aplican para ' : ' não se aplicam para '}{SL[st]}.{lang === 'es' ? ' El volumen ingresado es el Peak Day directo.' : ' O volume inserido é o Peak Day direto.'}
                  </div>
                )}
                {opResult && (
                  <div className="rounded-xl bg-[#FFE600]/20 border border-[#FFE600] px-4 py-3 mt-2">
                    <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                      {isFull ? (lang === 'es' ? 'Peak Day = Cap. Estática ÷ DOH × Factor' : 'Peak Day = Cap. Estática ÷ DOH × Fator') : t.config.volumenDiario}
                    </p>
                    <p className="text-2xl font-bold text-gray-900 mt-1">
                      {opResult.volumenPeakDay.toLocaleString('es-MX')} <span className="text-sm font-normal text-gray-500">{t.config.shipments}</span>
                    </p>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Globales */}
      <Card>
        <STitle>{t.config.parametrosGlobales}</STitle>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <NumInput label={t.config.horasOperativas} value={inputs.horasOperativas}
            unit={t.misc.hPorTurno} min={1} max={24} step={0.1}
            tip={t.config.horasOperativasTip}
            onChange={(v) => upd('horasOperativas', v)} />
          <NumInput label={t.config.gnp} value={inputs.gnp} unit={t.misc.shipH} min={1}
            tip={t.config.gnpTip}
            onChange={(v) => upd('gnp', v)} />
          <div>
            <NumInput
              label={t.config.safetyFactor}
              value={inputs.safetyFactor}
              unit="ej: 1.15 = +15%"
              min={1.0} max={2.0} step={0.05}
              tip={t.config.safetyFactorTip}
              onChange={(v) => upd('safetyFactor', v)}
            />
            <p className="mt-1 text-xs text-gray-400">
              {t.config.safetyFactorNote}
            </p>
          </div>
        </div>

        {/* Total Peak Day si es híbrido */}
        {inputs.siteTypes.length > 1 && (
          <div className="mt-4 rounded-xl bg-gray-800 text-white px-5 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide opacity-70">{t.config.volumenTotal}</span>
            <span className="text-2xl font-bold">{results.volumenPeakDay.toLocaleString('es-MX')} <span className="text-sm font-normal opacity-70">{t.config.shipments}</span></span>
          </div>
        )}
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: Vehículos (por operación)
// ─────────────────────────────────────────────────────────────────────────────
function TabVehiculos({ inputs, setInputs, results }: {
  inputs: Inputs;
  setInputs: (fn: (p: Inputs) => Inputs) => void;
  results: ReturnType<typeof calcular>;
}) {
  const t = useT();
  const SL = t.siteLabels;
  const [selectedOpRaw, setSelectedOp] = useState<SiteType>(inputs.siteTypes[0]);
  const selectedOp = inputs.siteTypes.includes(selectedOpRaw) ? selectedOpRaw : inputs.siteTypes[0];

  const vehicles = inputs.opVehicles[selectedOp] ?? DEFAULT_VEHICLES;
  const opResult  = results.opResults[selectedOp];

  const ibTotal = vehicles.reduce((s, v) => s + v.ibPercent, 0);
  const obTotal = vehicles.reduce((s, v) => s + v.obPercent, 0);

  const updV = (idx: number, key: string, val: number) =>
    setInputs((p) => {
      // Deep-copy to ensure no reference is shared with other ops
      const v = (p.opVehicles[selectedOp] ?? DEFAULT_VEHICLES).map((veh) => ({ ...veh }));
      v[idx] = { ...v[idx], [key]: val };
      return { ...p, opVehicles: { ...p.opVehicles, [selectedOp]: v } };
    });

  const normalize = (field: 'ibPercent' | 'obPercent') => {
    setInputs((p) => {
      // Deep-copy to ensure no reference is shared with other ops
      const vs = (p.opVehicles[selectedOp] ?? DEFAULT_VEHICLES).map((veh) => ({ ...veh }));
      const total = vs.reduce((s, v) => s + v[field], 0);
      if (total === 0) return p;
      let scaled = vs.map((v) => ({ ...v, [field]: Math.round(v[field] / total * 100) }));
      const diff = 100 - scaled.reduce((s, v) => s + (v[field] as number), 0);
      if (diff !== 0) {
        const maxIdx = scaled.reduce((mi, v, i) => (v[field] as number) > (scaled[mi][field] as number) ? i : mi, 0);
        scaled[maxIdx] = { ...scaled[maxIdx], [field]: (scaled[maxIdx][field] as number) + diff };
      }
      return { ...p, opVehicles: { ...p.opVehicles, [selectedOp]: scaled } };
    });
  };

  return (
    <Card>
      <STitle>{t.vehiculos.titulo}</STitle>
      <OpSelector siteTypes={inputs.siteTypes} selected={selectedOp} onChange={setSelectedOp} />

      {/* Banner de volumen por operación — deja claro qué volumen usa esta tabla */}
      {opResult && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl bg-indigo-50 border border-indigo-100 px-4 py-2.5">
          {inputs.siteTypes.length > 1 && (
            <span className="text-xs font-semibold text-indigo-600 uppercase tracking-wide">
              {SL[selectedOp]}
            </span>
          )}
          <span className="text-xs text-indigo-500">{t.vehiculos.volumenOp}</span>
          <span className="text-sm font-bold text-indigo-800">
            {opResult.volumenPeakDay.toLocaleString('es-MX')} {t.config.shipments}
          </span>
          <span className="text-xs text-indigo-400 italic">
            {t.vehiculos.formula}
          </span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-2 border-gray-200">
              <th className="text-left py-2 px-2 text-xs font-bold text-gray-600">{t.vehiculos.vehiculo}</th>
              <th className="text-center py-2 px-1 text-xs font-bold text-blue-600" colSpan={3}>{t.vehiculos.inbound}</th>
              <th className="w-3"></th>
              <th className="text-center py-2 px-1 text-xs font-bold text-yellow-600" colSpan={3}>{t.vehiculos.outbound}</th>
            </tr>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th></th>
              <th className="text-center py-1 px-1 text-xs text-gray-500">{t.vehiculos.percPart}</th>
              <th className="text-center py-1 px-1 text-xs text-gray-500">{t.vehiculos.sisVeh}</th>
              <th className="text-center py-1 px-1 text-xs text-blue-500 font-bold">{t.vehiculos.vehiculos}</th>
              <th></th>
              <th className="text-center py-1 px-1 text-xs text-gray-500">{t.vehiculos.percPart}</th>
              <th className="text-center py-1 px-1 text-xs text-gray-500">{t.vehiculos.sisVeh}</th>
              <th className="text-center py-1 px-1 text-xs text-yellow-600 font-bold">{t.vehiculos.vehiculos}</th>
            </tr>
          </thead>
          <tbody>
            {vehicles.map((v, idx) => {
              const res = opResult?.vehicleResults.find((r) => r.name === v.name);
              return (
                <tr key={v.name} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="py-2 px-2 font-semibold text-gray-700 whitespace-nowrap">{v.name}</td>
                  <td className="py-1 px-1">
                    <input type="number" min={0} max={100} step={1} value={v.ibPercent}
                      onChange={(e) => updV(idx, 'ibPercent', clamp(pf(e.target.value), 0, 100))}
                      className="w-16 rounded border border-gray-300 px-1 py-1 text-center text-sm focus:border-blue-400 focus:outline-none"
                      aria-label={`${v.name} IB %`} />
                  </td>
                  <td className="py-1 px-1">
                    <input type="number" min={0} step={1} value={v.ibSIs}
                      onChange={(e) => updV(idx, 'ibSIs', clamp(pf(e.target.value), 0, 999999))}
                      className="w-20 rounded border border-gray-300 px-1 py-1 text-center text-sm focus:border-blue-400 focus:outline-none"
                      aria-label={`${v.name} IB SIs`} />
                  </td>
                  <td className="py-1 px-2 text-center">
                    <span className="font-bold text-blue-700 bg-blue-50 rounded-full px-2 py-0.5 text-sm">
                      {res?.vehiculosIB.toLocaleString('es-MX') ?? 0}
                    </span>
                  </td>
                  <td className="text-gray-200 text-center">|</td>
                  <td className="py-1 px-1">
                    <input type="number" min={0} max={100} step={1} value={v.obPercent}
                      onChange={(e) => updV(idx, 'obPercent', clamp(pf(e.target.value), 0, 100))}
                      className="w-16 rounded border border-gray-300 px-1 py-1 text-center text-sm focus:border-yellow-400 focus:outline-none"
                      aria-label={`${v.name} OB %`} />
                  </td>
                  <td className="py-1 px-1">
                    <input type="number" min={0} step={1} value={v.obSIs}
                      onChange={(e) => updV(idx, 'obSIs', clamp(pf(e.target.value), 0, 999999))}
                      className="w-20 rounded border border-gray-300 px-1 py-1 text-center text-sm focus:border-yellow-400 focus:outline-none"
                      aria-label={`${v.name} OB SIs`} />
                  </td>
                  <td className="py-1 px-2 text-center">
                    <span className="font-bold text-yellow-700 bg-yellow-50 rounded-full px-2 py-0.5 text-sm">
                      {res?.vehiculosOB.toLocaleString('es-MX') ?? 0}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-gray-200 font-bold bg-gray-50">
              <td className="py-2 px-2 text-gray-600">{t.vehiculos.total}</td>
              <td className={`py-2 px-2 text-center text-sm ${ibTotal !== 100 ? 'text-red-600' : 'text-green-600'}`}>{ibTotal}%</td>
              <td></td>
              <td className="py-2 px-2 text-center text-blue-700">{opResult?.totalVehicIB.toLocaleString('es-MX') ?? 0}</td>
              <td></td>
              <td className={`py-2 px-2 text-center text-sm ${obTotal !== 0 && obTotal !== 100 ? 'text-red-600' : 'text-green-600'}`}>{obTotal}%</td>
              <td></td>
              <td className="py-2 px-2 text-center text-yellow-700">{opResult?.totalVehicOB.toLocaleString('es-MX') ?? 0}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {(ibTotal !== 100 || (obTotal !== 0 && obTotal !== 100)) && (
        <div className="mt-3 flex items-center justify-between bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          <p className="text-xs text-amber-600">
            {t.vehiculos.warningDistrib.replace('{ib}', String(ibTotal)).replace('{ob}', String(obTotal))}
          </p>
          <div className="flex gap-2">
            {ibTotal !== 100 && ibTotal > 0 && (
              <button onClick={() => normalize('ibPercent')}
                className="text-xs bg-blue-600 text-white rounded-lg px-3 py-1.5 font-semibold hover:bg-blue-700 transition-colors">
                {t.vehiculos.normalizarIB}
              </button>
            )}
            {obTotal !== 0 && obTotal !== 100 && (
              <button onClick={() => normalize('obPercent')}
                className="text-xs bg-yellow-500 text-white rounded-lg px-3 py-1.5 font-semibold hover:bg-yellow-600 transition-colors">
                {t.vehiculos.normalizarOB}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Resumen de totales agregados si es híbrido */}
      {inputs.siteTypes.length > 1 && (
        <div className="mt-4 pt-4 border-t border-gray-100">
          <p className="text-xs font-bold text-gray-500 uppercase mb-2">{t.vehiculos.totalesAgregados}</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-blue-50 border border-blue-100 px-3 py-2 text-center">
              <p className="text-xs text-blue-600 font-semibold">{t.vehiculos.vehicIBTotal}</p>
              <p className="text-xl font-bold text-blue-800">{results.totalVehicIB.toLocaleString('es-MX')}</p>
            </div>
            <div className="rounded-lg bg-yellow-50 border border-yellow-100 px-3 py-2 text-center">
              <p className="text-xs text-yellow-600 font-semibold">{t.vehiculos.vehicOBTotal}</p>
              <p className="text-xl font-bold text-yellow-800">{results.totalVehicOB.toLocaleString('es-MX')}</p>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: Tiempos de Patio
// ─────────────────────────────────────────────────────────────────────────────
function TimesCard({ label, color, times, onChange }: {
  label: string; color: string; times: YardTimes;
  onChange: (path: string, v: number) => void;
}) {
  const t = useT();
  return (
    <Card>
      <STitle>
        <span className={`inline-block w-5 h-5 ${color} rounded mr-2`}></span>
        {label}
      </STitle>
      <div className="space-y-3 mb-4">
        <NumInput label={t.tiempos.entradaEclusa} value={times.entradaEclusa} unit={t.misc.minVeh}
          min={0} max={60} step={0.5} onChange={(v) => onChange('entradaEclusa', v)} />
        <NumInput label={t.tiempos.salidaEclusa} value={times.salidaEclusa} unit={t.misc.minVeh}
          min={0} max={60} step={0.5} onChange={(v) => onChange('salidaEclusa', v)} />
        <NumInput label={t.tiempos.esperaExterna} value={times.esperaExterna} unit={t.misc.min}
          min={0} max={120} step={1} onChange={(v) => onChange('esperaExterna', v)} />
        <NumInput label={t.tiempos.esperaInterna} value={times.esperaInterna} unit={t.misc.min}
          min={0} max={120} step={1} onChange={(v) => onChange('esperaInterna', v)} />
      </div>
      <p className="text-xs font-bold text-gray-600 uppercase tracking-wide mb-2">{t.tiempos.tiemposEnDoca}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-gray-200">
              <th className="text-left py-1 px-1 text-gray-500">{t.vehiculos.vehiculo}</th>
              <th className="text-center py-1 px-1 text-blue-500">{t.tiempos.ibExt}</th>
              <th className="text-center py-1 px-1 text-blue-300">{t.tiempos.ibInt}</th>
              <th className="text-center py-1 px-1 text-yellow-500">{t.tiempos.obExt}</th>
            </tr>
          </thead>
          <tbody>
            {VEHICLE_TYPES.map((vName) => {
              const dt = times.vehicleDocaTimes[vName];
              return (
                <tr key={vName} className="border-b border-gray-50">
                  <td className="py-1 px-1 font-semibold text-gray-700">{vName}</td>
                  <td className="py-1 px-1">
                    <input type="number" min={0} max={600} step={1} value={dt.ibExt}
                      onChange={(e) => onChange(`vehicleDocaTimes.${vName}.ibExt`, clamp(pf(e.target.value), 0, 600))}
                      className="w-16 rounded border border-gray-300 px-1 py-0.5 text-center text-xs focus:outline-none focus:border-blue-400"
                      aria-label={`${vName} IB Ext`} />
                  </td>
                  <td className="py-1 px-1">
                    <input type="number" min={0} max={600} step={1} value={dt.ibInt}
                      onChange={(e) => onChange(`vehicleDocaTimes.${vName}.ibInt`, clamp(pf(e.target.value), 0, 600))}
                      className="w-16 rounded border border-gray-300 px-1 py-0.5 text-center text-xs focus:outline-none focus:border-blue-300"
                      aria-label={`${vName} IB Int`} />
                  </td>
                  <td className="py-1 px-1">
                    <input type="number" min={0} max={600} step={1} value={dt.obExt}
                      onChange={(e) => onChange(`vehicleDocaTimes.${vName}.obExt`, clamp(pf(e.target.value), 0, 600))}
                      className="w-16 rounded border border-gray-300 px-1 py-0.5 text-center text-xs focus:outline-none focus:border-yellow-400"
                      aria-label={`${vName} OB Ext`} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function TabTiempos({ inputs, setInputs }: {
  inputs: Inputs; setInputs: (fn: (p: Inputs) => Inputs) => void;
}) {
  const updTimes = (op: 'timesFull' | 'timesXD' | 'timesSVC', path: string, v: number) => {
    setInputs((p) => {
      const parts = path.split('.');
      if (parts.length === 1) {
        return { ...p, [op]: { ...p[op], [path]: v } };
      }
      const [, vName, field] = parts;
      return {
        ...p,
        [op]: {
          ...p[op],
          vehicleDocaTimes: {
            ...p[op].vehicleDocaTimes,
            [vName]: { ...p[op].vehicleDocaTimes[vName as VehicleTypeName], [field]: v },
          },
        },
      };
    });
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      {(inputs.siteTypes.includes('FULL') || inputs.siteTypes.includes('RC')) && (
        <TimesCard label="Full / Receiving" color="bg-blue-500"
          times={inputs.timesFull} onChange={(path, v) => updTimes('timesFull', path, v)} />
      )}
      {inputs.siteTypes.includes('XD') && (
        <TimesCard label="Crossdocking" color="bg-purple-500"
          times={inputs.timesXD} onChange={(path, v) => updTimes('timesXD', path, v)} />
      )}
      {inputs.siteTypes.includes('SVC') && (
        <TimesCard label="Service Center" color="bg-teal-500"
          times={inputs.timesSVC} onChange={(path, v) => updTimes('timesSVC', path, v)} />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: Curva Horaria (por operación)
// ─────────────────────────────────────────────────────────────────────────────

const VEH_COLORS: Record<VehicleTypeName, string> = {
  Moto:    '#ef4444',
  Carro:   '#22c55e',
  Van:     '#3483FA',
  Trailer: '#8b5cf6',
  Bitrem:  '#f97316',
  VUC:     '#14b8a6',
};

function CurveInput({ label, curve, vehicleResults, direction, onChange, onApplyPreset }: {
  label: string;
  curve: number[];
  vehicleResults: VehicleResult[];
  direction: 'IB' | 'OB';
  onChange: (idx: number, v: number) => void;
  onApplyPreset: (preset: CurvePresetKey) => void;
}) {
  const t = useT();
  const CURVE_PRESET_LABELS_T = t.curvePresets;
  const total = curve.reduce((s, v) => s + v, 0);

  // Vehículos activos en esta dirección (> 0)
  const activeVeh = vehicleResults.filter((v) =>
    direction === 'IB' ? v.vehiculosIB > 0 : v.vehiculosOB > 0
  );

  // Datos hora a hora desglosados por tipo de vehículo
  const chartData = curve.map((pct, h) => {
    const factor = pct / (total || 100);
    const row: Record<string, number | string> = { hora: `${String(h).padStart(2, '0')}h` };
    let rowTotal = 0;
    vehicleResults.forEach((v) => {
      const cnt = direction === 'IB' ? v.vehiculosIB : v.vehiculosOB;
      const val = Math.round(cnt * factor * 10) / 10;
      row[v.name] = val;
      rowTotal += val;
    });
    row['_total'] = Math.round(rowTotal * 10) / 10;
    return row;
  });

  const totalVehic = vehicleResults.reduce(
    (s, v) => s + (direction === 'IB' ? v.vehiculosIB : v.vehiculosOB), 0
  );

  return (
    <Card>
      <STitle>{label}</STitle>

      {/* Presets */}
      <div className="mb-3">
        <p className="text-xs font-semibold text-gray-500 mb-1.5">{t.curva.preset}</p>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(CURVE_PRESET_LABELS) as CurvePresetKey[]).map((key) => (
            <button key={key} onClick={() => onApplyPreset(key)}
              className="text-xs border border-gray-200 rounded-lg px-2.5 py-1 text-gray-600 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 transition-all font-medium">
              {CURVE_PRESET_LABELS_T[key]}
            </button>
          ))}
        </div>
      </div>

      <p className="text-xs text-gray-500 mb-3">
        {t.curva.sumaActual} <span className={total === 100 ? 'text-green-600 font-bold' : 'text-red-500 font-bold'}>{total}%</span>
        {total !== 100 && ` ${t.curva.debeSumar}`}
        {totalVehic > 0 && (
          <span className="ml-3 text-gray-400">
            {t.curva.totalDiario} <b className="text-gray-700">{Math.round(totalVehic * 10) / 10}</b> {t.curva.veh}
          </span>
        )}
      </p>

      {/* Grid de porcentajes */}
      <div className="grid grid-cols-6 gap-1 mb-4">
        {curve.map((pct, h) => (
          <div key={h} className="text-center">
            <p className="text-xs text-gray-400 mb-0.5">{String(h).padStart(2, '0')}h</p>
            <input type="number" min={0} max={100} step={0.1} value={pct}
              onChange={(e) => onChange(h, clamp(pf(e.target.value), 0, 100))}
              className="w-full rounded border border-gray-300 px-1 py-1 text-center text-xs focus:border-blue-400 focus:outline-none"
              aria-label={`Hora ${h}`} />
          </div>
        ))}
      </div>

      {/* Gráfico de barras apiladas por tipo de vehículo */}
      <p className="text-xs font-semibold text-gray-600 mb-2">
        {t.curva.vehiculosPorHora}
      </p>
      {activeVeh.length > 0 ? (
        <>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartData} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="hora" tick={{ fontSize: 8 }} interval={2} />
              <YAxis tick={{ fontSize: 9 }} />
              <Tooltip
                formatter={(value: number, name: string) => [`${value} ${t.curva.veh}`, name]}
                labelFormatter={(l) => `Hora ${l}`}
              />
              <Legend iconSize={8} iconType="square" wrapperStyle={{ fontSize: 10, paddingTop: 4 }} />
              {activeVeh.map((v) => (
                <Bar key={v.name} dataKey={v.name} stackId="a"
                  fill={VEH_COLORS[v.name as VehicleTypeName]}
                  radius={activeVeh[activeVeh.length - 1]?.name === v.name ? [2, 2, 0, 0] : [0, 0, 0, 0]}
                >
                  <LabelList
                    dataKey={v.name}
                    position="inside"
                    style={{ fontSize: 9, fill: '#fff', fontWeight: 700 }}
                    formatter={(val: number) => val >= 1 ? Math.round(val) : ''}
                  />
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>

          {/* Tabla desglosada hora × tipo de vehículo */}
          <div className="mt-4 overflow-x-auto">
            <p className="text-xs font-semibold text-gray-600 mb-1.5">{t.curva.tablaDetallada}</p>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b-2 border-gray-200">
                  <th className="text-left py-1.5 px-2 text-gray-500 whitespace-nowrap">{t.capacidades.hora}</th>
                  {activeVeh.map((v) => (
                    <th key={v.name} className="text-right py-1.5 px-2 font-semibold whitespace-nowrap"
                      style={{ color: VEH_COLORS[v.name as VehicleTypeName] }}>
                      {v.name}
                    </th>
                  ))}
                  <th className="text-right py-1.5 px-2 font-bold text-gray-700">{t.vehiculos.total}</th>
                </tr>
              </thead>
              <tbody>
                {chartData.map((row, h) => {
                  const rowHasVehicles = (row['_total'] as number) > 0;
                  return (
                    <tr key={h}
                      className={`border-b border-gray-50 ${rowHasVehicles ? 'hover:bg-gray-50' : 'opacity-40'}`}>
                      <td className="py-1 px-2 text-gray-500 whitespace-nowrap">
                        {String(h).padStart(2, '0')}:00
                      </td>
                      {activeVeh.map((v) => (
                        <td key={v.name} className="py-1 px-2 text-right font-medium"
                          style={{ color: (row[v.name] as number) > 0 ? VEH_COLORS[v.name as VehicleTypeName] : '#d1d5db' }}>
                          {(row[v.name] as number) > 0 ? row[v.name] : '—'}
                        </td>
                      ))}
                      <td className="py-1 px-2 text-right font-bold text-gray-700">
                        {(row['_total'] as number) > 0 ? row['_total'] : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-gray-200 bg-gray-50 font-bold">
                  <td className="py-1.5 px-2 text-gray-600">{t.curva.totalDia}</td>
                  {activeVeh.map((v) => (
                    <td key={v.name} className="py-1.5 px-2 text-right"
                      style={{ color: VEH_COLORS[v.name as VehicleTypeName] }}>
                      {Math.round((direction === 'IB' ? v.vehiculosIB : v.vehiculosOB) * 10) / 10}
                    </td>
                  ))}
                  <td className="py-1.5 px-2 text-right text-gray-700">
                    {Math.round(totalVehic * 10) / 10}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      ) : (
        <p className="text-xs text-gray-400 italic py-4 text-center">
          {t.curva.sinVehiculos}
        </p>
      )}
    </Card>
  );
}

function TabCurva({ inputs, setInputs, results }: {
  inputs: Inputs; setInputs: (fn: (p: Inputs) => Inputs) => void;
  results: ReturnType<typeof calcular>;
}) {
  const t = useT();
  const SL = t.siteLabels;
  const [selectedOpRaw, setSelectedOp] = useState<SiteType>(inputs.siteTypes[0]);
  const selectedOp = inputs.siteTypes.includes(selectedOpRaw) ? selectedOpRaw : inputs.siteTypes[0];

  const curves = inputs.opCurves[selectedOp] ?? { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] };
  const opResult = results.opResults[selectedOp];

  const updIB = (idx: number, v: number) =>
    setInputs((p) => {
      const cur = { ...(p.opCurves[selectedOp] ?? { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] }) };
      const ib = [...cur.ib]; ib[idx] = v;
      return { ...p, opCurves: { ...p.opCurves, [selectedOp]: { ...cur, ib } } };
    });

  const updOB = (idx: number, v: number) =>
    setInputs((p) => {
      const cur = { ...(p.opCurves[selectedOp] ?? { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] }) };
      const ob = [...cur.ob]; ob[idx] = v;
      return { ...p, opCurves: { ...p.opCurves, [selectedOp]: { ...cur, ob } } };
    });

  const applyPresetIB = (key: CurvePresetKey) =>
    setInputs((p) => {
      const cur = { ...(p.opCurves[selectedOp] ?? { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] }) };
      return { ...p, opCurves: { ...p.opCurves, [selectedOp]: { ...cur, ib: [...CURVE_PRESETS[key]] } } };
    });

  const applyPresetOB = (key: CurvePresetKey) =>
    setInputs((p) => {
      const cur = { ...(p.opCurves[selectedOp] ?? { ib: [...DEFAULT_HOURLY_CURVE], ob: [...DEFAULT_HOURLY_CURVE] }) };
      return { ...p, opCurves: { ...p.opCurves, [selectedOp]: { ...cur, ob: [...CURVE_PRESETS[key]] } } };
    });

  return (
    <div className="space-y-4">
      {inputs.siteTypes.length > 1 && (
        <Card>
          <p className="text-xs font-semibold text-gray-500 mb-2">{t.curva.seleccionarOp}</p>
          <OpSelector siteTypes={inputs.siteTypes} selected={selectedOp} onChange={setSelectedOp} />
          <p className="text-xs text-gray-400">
            {t.curva.vehiculosOp} <b>{SL[selectedOp]}</b>.
          </p>
        </Card>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <CurveInput
          label={`${t.curva.ibCurva} — ${SL[selectedOp]}`}
          curve={curves.ib}
          vehicleResults={opResult?.vehicleResults ?? []}
          direction="IB"
          onChange={updIB}
          onApplyPreset={applyPresetIB}
        />
        <CurveInput
          label={`${t.curva.obCurva} — ${SL[selectedOp]}`}
          curve={curves.ob}
          vehicleResults={opResult?.vehicleResults ?? []}
          direction="OB"
          onChange={updOB}
          onApplyPreset={applyPresetOB}
        />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: Capacidades
// ─────────────────────────────────────────────────────────────────────────────

// Calcula docas necesarias hora a hora para una op individual
function computeOpHourlyDocas(opResult: OpResult, direction: 'IB' | 'OB'): number[] {
  return Array.from({ length: 24 }, (_, hour) => {
    const curveRow = opResult.hourlyCurveRows[hour];
    const totalVehic = direction === 'IB' ? opResult.totalVehicIB : opResult.totalVehicOB;
    let total = 0;
    for (const vResult of opResult.vehicleResults) {
      const vehicHour = totalVehic > 0
        ? (direction === 'IB' ? curveRow.vehicIB : curveRow.vehicOB) *
          ((direction === 'IB' ? vResult.vehiculosIB : vResult.vehiculosOB) / totalVehic)
        : 0;
      const docaTimes = opResult.times.vehicleDocaTimes[vResult.name];
      const timeMin = direction === 'IB' ? (docaTimes?.ibExt ?? 0) : (docaTimes?.obExt ?? 0);
      total += timeMin > 0 ? vehicHour * timeMin / 60 : 0;
    }
    return Math.round(total * 10) / 10;
  });
}

const OP_CHART_COLOR: Record<SiteType, { ib: string; ob: string }> = {
  FULL: { ib: '#3483FA', ob: '#FFB800' },
  RC:   { ib: '#22c55e', ob: '#f97316' },
  XD:   { ib: '#8b5cf6', ob: '#ec4899' },
  SVC:  { ib: '#14b8a6', ob: '#f59e0b' },
};

function TabCapacidades({ results, siteTypes }: {
  results: ReturnType<typeof calcular>;
  siteTypes: SiteType[];
}) {
  const t = useT();
  const SL = t.siteLabels;
  const eclusaChartData = results.hourlyEclusa.map((r) => ({
    hora: `${String(r.hour).padStart(2, '0')}h`,
    eclusas: r.eclusasNeeded,
  }));

  const docasIBChartData = results.hourlyDocasIB.map((r, i) => ({
    hora: `${String(i).padStart(2, '0')}h`,
    total: r.total,
  }));

  const docasOBChartData = results.hourlyDocasOB.map((r, i) => ({
    hora: `${String(i).padStart(2, '0')}h`,
    total: r.total,
  }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-4">
        <KpiCard label={t.capacidades.eclusasRec} value={results.maxEclusas} sub={t.capacidades.maximoHora} color="green" />
        <KpiCard label={t.capacidades.docasIBRec} value={results.maxDocasIB} sub={t.capacidades.maximoHora} color="blue" />
        <KpiCard label={t.capacidades.docasOBRec} value={results.maxDocasOB} sub={t.capacidades.maximoHora} color="yellow" />
      </div>

      <Card>
        <STitle>{t.capacidades.eclusasTitulo}</STitle>
        <p className="text-xs text-gray-500 mb-3">
          {t.capacidades.eclusasFormula}
        </p>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={eclusaChartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="hora" tick={{ fontSize: 9 }} interval={1} />
            <YAxis tick={{ fontSize: 10 }} />
            <Tooltip formatter={(v: number) => [`${v}`, t.capacidades.eclusas]} />
            <ReferenceLine y={results.maxEclusas} stroke="#22c55e" strokeDasharray="4 4"
              label={{ value: `Máx: ${results.maxEclusas}`, fill: '#16a34a', fontSize: 11 }} />
            <Bar dataKey="eclusas" fill="#3483FA" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-1 px-2 text-gray-500">{t.capacidades.hora}</th>
                <th className="text-right py-1 px-2 text-blue-500">{t.capacidades.vehicIB}</th>
                <th className="text-right py-1 px-2 text-yellow-500">{t.capacidades.vehicOB}</th>
                <th className="text-right py-1 px-2 text-gray-500">{t.capacidades.totalVeh}</th>
                <th className="text-right py-1 px-2 text-gray-700 font-bold">{t.capacidades.eclusas}</th>
              </tr>
            </thead>
            <tbody>
              {results.hourlyEclusa.map((r) => (
                <tr key={r.hour} className={`border-b border-gray-50 ${r.eclusasNeeded === results.maxEclusas ? 'bg-green-50 font-bold' : 'hover:bg-gray-50'}`}>
                  <td className="py-1 px-2">{String(r.hour).padStart(2, '0')}:00</td>
                  <td className="py-1 px-2 text-right text-blue-600">{r.vehicIBHour}</td>
                  <td className="py-1 px-2 text-right text-yellow-600">{r.vehicOBHour}</td>
                  <td className="py-1 px-2 text-right">{r.totalVehicHour}</td>
                  <td className="py-1 px-2 text-right font-semibold">
                    {r.eclusasNeeded}
                    {r.eclusasNeeded === results.maxEclusas && " ✅"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Docas por operación (cuando hay más de una op activa) ── */}
      {siteTypes.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-gray-700 flex items-center gap-2">
            <span>{t.capacidades.docasPorOp}</span>
            <span className="text-xs font-normal text-gray-400">{t.capacidades.horaAHora}</span>
          </h3>
          {siteTypes.map((st) => {
            const opRes = results.opResults[st];
            if (!opRes) return null;
            const ibData = computeOpHourlyDocas(opRes, 'IB');
            const obData = computeOpHourlyDocas(opRes, 'OB');
            const maxIB = Math.ceil(Math.max(...ibData, 0));
            const maxOB = Math.ceil(Math.max(...obData, 0));
            const ibChart = ibData.map((v, h) => ({ hora: `${String(h).padStart(2,'0')}h`, docas: v }));
            const obChart = obData.map((v, h) => ({ hora: `${String(h).padStart(2,'0')}h`, docas: v }));
            const colors = OP_CHART_COLOR[st];
            return (
              <Card key={st}>
                <div className="flex items-center gap-2 mb-3">
                  <span className={`inline-block w-3 h-3 rounded-full`}
                    style={{ background: colors.ib }} />
                  <STitle>{SL[st]}</STitle>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* IB */}
                  <div>
                    <p className="text-xs font-semibold text-gray-600 mb-1">
                      {t.capacidades.docasIBNec}
                      <span className="ml-2 font-normal text-gray-400">{t.capacidades.max} <b style={{ color: colors.ib }}>{maxIB}</b></span>
                    </p>
                    <ResponsiveContainer width="100%" height={160}>
                      <BarChart data={ibChart} margin={{ top: 4, right: 4, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                        <XAxis dataKey="hora" tick={{ fontSize: 8 }} interval={2} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(v: number) => [`${v}`, `${t.capacidades.docasIBNec}`]} />
                        {maxIB > 0 && (
                          <ReferenceLine y={maxIB} stroke={colors.ib} strokeDasharray="4 4"
                            label={{ value: `Máx: ${maxIB}`, fill: colors.ib, fontSize: 10 }} />
                        )}
                        <Bar dataKey="docas" fill={colors.ib} radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  {/* OB */}
                  <div>
                    <p className="text-xs font-semibold text-gray-600 mb-1">
                      {t.capacidades.docasOBNec}
                      <span className="ml-2 font-normal text-gray-400">{t.capacidades.max} <b style={{ color: colors.ob }}>{maxOB}</b></span>
                    </p>
                    <ResponsiveContainer width="100%" height={160}>
                      <BarChart data={obChart} margin={{ top: 4, right: 4, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                        <XAxis dataKey="hora" tick={{ fontSize: 8 }} interval={2} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip formatter={(v: number) => [`${v}`, `${t.capacidades.docasOBNec}`]} />
                        {maxOB > 0 && (
                          <ReferenceLine y={maxOB} stroke={colors.ob} strokeDasharray="4 4"
                            label={{ value: `Máx: ${maxOB}`, fill: colors.ob, fontSize: 10 }} />
                        )}
                        <Bar dataKey="docas" fill={colors.ob} radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Totales agregados ── */}
      <Card>
        <STitle>{t.capacidades.docasIBTitulo}</STitle>
        <p className="text-xs text-gray-500 mb-3">
          {t.capacidades.vehicTipoFormula}
        </p>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={docasIBChartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="hora" tick={{ fontSize: 9 }} interval={1} />
            <YAxis tick={{ fontSize: 10 }} />
            <Tooltip formatter={(v: number) => [`${v}`, t.capacidades.docasIBTitulo.slice(0,10)]} />
            <ReferenceLine y={results.maxDocasIB} stroke="#3483FA" strokeDasharray="4 4"
              label={{ value: `Máx: ${results.maxDocasIB}`, fill: '#1d6fe8', fontSize: 11 }} />
            <Bar dataKey="total" fill="#3483FA" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-1 px-2 text-gray-500">{t.capacidades.hora}</th>
                {VEHICLE_TYPES.map(vt => (
                  <th key={vt} className="text-right py-1 px-2 text-gray-500">{vt}</th>
                ))}
                <th className="text-right py-1 px-2 font-bold text-gray-700">{t.capacidades.total}</th>
              </tr>
            </thead>
            <tbody>
              {results.hourlyDocasIB.map((r, i) => (
                <tr key={i} className={`border-b border-gray-50 ${r.total === results.maxDocasIB ? 'bg-blue-50 font-bold' : 'hover:bg-gray-50'}`}>
                  <td className="py-1 px-2">{String(i).padStart(2, '0')}:00</td>
                  {VEHICLE_TYPES.map(vt => (
                    <td key={vt} className="py-1 px-2 text-right text-gray-600">{r.byVehicle[vt] ?? 0}</td>
                  ))}
                  <td className="py-1 px-2 text-right font-semibold text-blue-700">
                    {r.total}{r.total === results.maxDocasIB && " ✅"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <STitle>{t.capacidades.docasOBTitulo}</STitle>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={docasOBChartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis dataKey="hora" tick={{ fontSize: 9 }} interval={1} />
            <YAxis tick={{ fontSize: 10 }} />
            <Tooltip formatter={(v: number) => [`${v}`, t.capacidades.docasOBTitulo.slice(0,10)]} />
            <ReferenceLine y={results.maxDocasOB} stroke="#FFB800" strokeDasharray="4 4"
              label={{ value: `Máx: ${results.maxDocasOB}`, fill: '#b45309', fontSize: 11 }} />
            <Bar dataKey="total" fill="#FFB800" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-1 px-2 text-gray-500">{t.capacidades.hora}</th>
                {VEHICLE_TYPES.map(vt => (
                  <th key={vt} className="text-right py-1 px-2 text-gray-500">{vt}</th>
                ))}
                <th className="text-right py-1 px-2 font-bold text-gray-700">{t.capacidades.total}</th>
              </tr>
            </thead>
            <tbody>
              {results.hourlyDocasOB.map((r, i) => (
                <tr key={i} className={`border-b border-gray-50 ${r.total === results.maxDocasOB ? 'bg-yellow-50 font-bold' : 'hover:bg-gray-50'}`}>
                  <td className="py-1 px-2">{String(i).padStart(2, '0')}:00</td>
                  {VEHICLE_TYPES.map(vt => (
                    <td key={vt} className="py-1 px-2 text-right text-gray-600">{r.byVehicle[vt] ?? 0}</td>
                  ))}
                  <td className="py-1 px-2 text-right font-semibold text-yellow-700">
                    {r.total}{r.total === results.maxDocasOB && " ✅"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: Nave Finalista
// ─────────────────────────────────────────────────────────────────────────────
function TabNave({ inputs, setInputs }: {
  inputs: Inputs; setInputs: (fn: (p: Inputs) => Inputs) => void;
}) {
  const t = useT();
  const f = inputs.facility;
  const updF = (key: keyof typeof f, val: number | string) =>
    setInputs((p) => ({ ...p, facility: { ...p.facility, [key]: val } }));

  const docasIntCalc = f.m2Sitio > 0 ? Math.floor(f.m2Sitio / 545) : 0;
  const docasExtCalc = f.m2Sitio > 0 ? Math.floor(f.m2Sitio / 500) : 0;

  return (
    <div className="space-y-6">
      <Card>
        <STitle>{t.nave.modoAnalisis}</STitle>
        <div className="grid grid-cols-2 gap-4">
          {(['supuestos', 'masterplan'] as const).map((mode) => (
            <button key={mode} onClick={() => updF('mode', mode)}
              className={`rounded-xl border-2 px-4 py-4 text-left transition-all ${f.mode === mode ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>
              <p className="font-bold text-sm text-gray-800">
                {mode === 'supuestos' ? t.nave.supuestos : t.nave.masterplan}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                {mode === 'supuestos' ? t.nave.supuestosDesc : t.nave.masterplanDesc}
              </p>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {f.mode === 'supuestos' ? (
          <Card>
            <STitle>{t.nave.calculoPorMetraje}</STitle>
            <div className="space-y-3">
              <NumInput label={t.nave.tamanoSitio} value={f.m2Sitio} unit={t.misc.m2} step={500}
                onChange={(v) => updF('m2Sitio', v)} />
              <div className="rounded-lg bg-blue-50 border border-blue-100 px-4 py-3 space-y-1">
                <p className="text-xs font-semibold text-blue-700">{t.nave.docasAutoTitle}</p>
                <p className="text-sm text-blue-800">{t.nave.docasInternas} <b>{Math.floor(docasIntCalc / 2)}</b> / <b>{Math.floor(docasIntCalc / 2)}</b> <span className="text-xs opacity-70">{t.nave.ladoA} / {t.nave.ladoB} {t.nave.docasInternasFml}</span></p>
                <p className="text-sm text-blue-800">{t.nave.docasExternas} <b>{Math.floor(docasExtCalc / 2)}</b> / <b>{Math.floor(docasExtCalc / 2)}</b> <span className="text-xs opacity-70">{t.nave.ladoA} / {t.nave.ladoB} {t.nave.docasExternasFml}</span></p>
              </div>
              <NumInput label={t.nave.eclusasDisp} value={f.eclusasDisp} unit={t.misc.unidades} max={50}
                onChange={(v) => updF('eclusasDisp', v)} />
            </div>
          </Card>
        ) : (
          <Card>
            <STitle>{t.nave.inputsNave}</STitle>
            <div className="space-y-3">
              <NumInput label={t.nave.eclusasDisp} value={f.eclusasDisp} unit={t.misc.unidades} max={50} onChange={(v) => updF('eclusasDisp', v)} />
              <NumInput label={t.nave.docasExtIB} value={f.docasExtIBDisp} unit={t.misc.unidades} onChange={(v) => updF('docasExtIBDisp', v)} />
              <NumInput label={t.nave.docasExtOB} value={f.docasExtOBDisp} unit={t.misc.unidades} onChange={(v) => updF('docasExtOBDisp', v)} />
              <NumInput label={t.nave.docasIntIB} value={f.docasIntIBDisp} unit={t.misc.unidades} onChange={(v) => updF('docasIntIBDisp', v)} />
              <NumInput label={t.nave.docasIntOB} value={f.docasIntOBDisp} unit={t.misc.unidades} onChange={(v) => updF('docasIntOBDisp', v)} />
            </div>
          </Card>
        )}
        <Card>
          <STitle>{t.nave.estacionamientos}</STitle>
          <div className="space-y-3">
            <NumInput label={t.nave.vagasExtFret} value={f.vagasExtFretados} unit={t.misc.unidades} onChange={(v) => updF('vagasExtFretados', v)} />
            <NumInput label={t.nave.vagasIntCarr} value={f.vagasIntCarretas} unit={t.misc.unidades} onChange={(v) => updF('vagasIntCarretas', v)} />
            <NumInput label={t.nave.vagasExtCarr} value={f.vagasExtCarretas} unit={t.misc.unidades} onChange={(v) => updF('vagasExtCarretas', v)} />
            <NumInput label={t.nave.vagasADM} value={f.vagasADM} unit={t.misc.unidades} onChange={(v) => updF('vagasADM', v)} />
          </div>
        </Card>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: Resultados
// ─────────────────────────────────────────────────────────────────────────────
const OP_BADGE_COLORS: Record<SiteType, string> = {
  FULL: 'bg-blue-100 text-blue-800 border-blue-200',
  RC:   'bg-green-100 text-green-800 border-green-200',
  XD:   'bg-purple-100 text-purple-800 border-purple-200',
  SVC:  'bg-teal-100 text-teal-800 border-teal-200',
};

function exportResultadosPDF(inputs: Inputs, results: ReturnType<typeof calcular>, lang: Lang = 'es') {
  const T = TRANSLATIONS[lang];
  const isSupuestos = inputs.facility.mode === 'supuestos';
  const isHybrid = inputs.siteTypes.length > 1;
  const sfPct = Math.round((inputs.safetyFactor - 1) * 100);
  const locale = lang === 'pt' ? 'pt-BR' : 'es-MX';
  const now = new Date().toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' });

  const opRowsHtml = isHybrid
    ? inputs.siteTypes.map((st) => {
        const opRes = results.opResults[st];
        if (!opRes) return '';
        return `<div style="border:1px solid #e5e7eb;border-radius:8px;padding:12px;margin-right:8px;min-width:130px;display:inline-block;vertical-align:top">
          <p style="font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;margin:0 0 4px">${T.siteLabels[st]}</p>
          <p style="font-size:20px;font-weight:800;color:#111827;margin:0">${opRes.volumenPeakDay.toLocaleString(locale)}</p>
          <p style="font-size:10px;color:#9ca3af;margin:2px 0 6px">${T.resultados.shipmentsPeakDay}</p>
          <p style="font-size:11px;margin:2px 0">IB: <b>${opRes.totalVehicIB.toLocaleString(locale)}</b> ${T.curva.veh}</p>
          <p style="font-size:11px;margin:2px 0">OB: <b>${opRes.totalVehicOB.toLocaleString(locale)}</b> ${T.curva.veh}</p>
        </div>`;
      }).join('')
    : '';

  const resourceRowsHtml = results.resourceTable.map((row) => {
    const necesarioCell = `<td style="padding:7px 10px;text-align:center">${row.necesario}</td>`;
    const bufferCell = `<td style="padding:7px 10px;text-align:center;font-weight:700;color:#4338ca">${row.necesarioAjustado}</td>`;
    if (isSupuestos) {
      return `<tr style="border-bottom:1px solid #f3f4f6">
        <td style="padding:7px 10px;font-size:11px;color:#374151">${row.recurso}</td>
        ${necesarioCell}${bufferCell}
      </tr>`;
    }
    const dispCell = typeof row.disponible === 'string'
      ? `<td style="padding:7px 10px;text-align:center;color:#9ca3af;font-style:italic;font-size:11px">${row.disponible}</td>`
      : `<td style="padding:7px 10px;text-align:center">${row.disponible}</td>`;
    const utilizColor = row.utilizacion === 0 ? '#d1d5db'
      : row.utilizacion <= 70 ? '#15803d' : row.utilizacion <= 85 ? '#a16207'
      : row.utilizacion <= 95 ? '#c2410c' : '#b91c1c';
    const utilizCell = `<td style="padding:7px 10px;text-align:center;font-weight:600;color:${utilizColor}">${row.utilizacion > 0 ? row.utilizacion.toFixed(1) + '%' : '—'}</td>`;
    const riskBg: Record<string, string> = { sin_riesgo: '#dcfce7', bajo: '#fef9c3', moderado: '#ffedd5', alto: '#fee2e2' };
    const riskFg: Record<string, string> = { sin_riesgo: '#15803d', bajo: '#a16207', moderado: '#c2410c', alto: '#b91c1c' };
    const riskCell = `<td style="padding:7px 10px;text-align:center"><span style="background:${riskBg[row.risk]};color:${riskFg[row.risk]};border-radius:999px;padding:2px 8px;font-size:10px;font-weight:600">${T.risk[row.risk]}</span></td>`;
    return `<tr style="border-bottom:1px solid #f3f4f6">
      <td style="padding:7px 10px;font-size:11px;color:#374151">${row.recurso}</td>
      ${dispCell}${necesarioCell}${utilizCell}${bufferCell}${riskCell}
    </tr>`;
  }).join('');

  const thStyle = 'padding:8px 10px;font-size:11px;font-weight:700;color:#374151;background:#f9fafb;border-bottom:2px solid #e5e7eb;';

  const resourceHeaderHtml = isSupuestos
    ? `<th style="${thStyle}">${T.resultados.recurso}</th><th style="${thStyle}text-align:center">${T.resultados.necesario}</th><th style="${thStyle}text-align:center;color:#4338ca">${T.resultados.conBuffer} (+${sfPct}%)</th>`
    : `<th style="${thStyle}">${T.resultados.recurso}</th><th style="${thStyle}text-align:center">${T.resultados.disponible}</th><th style="${thStyle}text-align:center">${T.resultados.necesario}</th><th style="${thStyle}text-align:center;color:#1d4ed8">${T.resultados.utilizacion}</th><th style="${thStyle}text-align:center;color:#4338ca">${T.resultados.conBuffer} (+${sfPct}%)</th><th style="${thStyle}text-align:center">${T.resultados.riesgo}</th>`;

  const vehicleRowsHtml = results.vehicleResults.map((v) =>
    `<tr style="border-bottom:1px solid #f3f4f6">
      <td style="padding:6px 10px;font-weight:600">${v.name}</td>
      <td style="padding:6px 10px;text-align:center;color:#1d4ed8;font-weight:700">${v.vehiculosIB.toLocaleString(locale)}</td>
      <td style="padding:6px 10px;text-align:center;color:#a16207;font-weight:700">${v.vehiculosOB.toLocaleString(locale)}</td>
    </tr>`
  ).join('');

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"/>
  <title>Calculadora de Patio — Resultados</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;font-size:12px;color:#111827;margin:0;padding:24px;background:#fff}
    h1{font-size:20px;font-weight:800;margin:0 0 2px}
    h2{font-size:13px;font-weight:700;color:#374151;margin:18px 0 8px;border-bottom:1px solid #e5e7eb;padding-bottom:4px}
    table{width:100%;border-collapse:collapse;font-size:12px}
    .kpi{display:inline-block;background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:10px 16px;margin:0 8px 8px 0;min-width:120px;vertical-align:top}
    .kpi-label{font-size:9px;font-weight:700;color:#0369a1;text-transform:uppercase;letter-spacing:.05em}
    .kpi-value{font-size:24px;font-weight:800;color:#0c4a6e;margin:2px 0}
    .kpi-sub{font-size:9px;color:#64748b}
    @media print{body{padding:12px}@page{margin:16mm 12mm}}
  </style></head><body>
  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;border-bottom:3px solid #FFE600;padding-bottom:12px">
    <div>
      <p style="font-size:10px;color:#6b7280;margin:0 0 2px">${T.pdf.subtitle}</p>
      <h1>${T.pdf.titulo}</h1>
      <p style="font-size:11px;color:#374151;margin:4px 0 0">${inputs.siteTypes.map((s) => T.siteLabels[s]).join(' + ')} · ${countryFlag(inputs.country)} ${countryLabel(inputs.country)} · ${now}</p>
    </div>
    <div style="background:#FFE600;border-radius:8px;padding:8px 14px;font-weight:800;font-size:13px;color:#111">
      ${inputs.facility.mode === 'supuestos' ? T.pdf.modoSupuestos : T.pdf.modoMasterplan}
    </div>
  </div>

  <h2>${T.pdf.kpisTitulo}</h2>
  <div>
    <div class="kpi">
      <div class="kpi-label">${isHybrid ? T.pdf.volumenTotal : T.pdf.volumen}</div>
      <div class="kpi-value">${results.volumenPeakDay.toLocaleString(locale)}</div>
      <div class="kpi-sub">${T.pdf.shipments}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${T.pdf.eclusas}</div>
      <div class="kpi-value">${results.maxEclusas}</div>
      <div class="kpi-sub">${T.pdf.maxCurva}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${T.pdf.docasIB}</div>
      <div class="kpi-value">${results.maxDocasIB}</div>
      <div class="kpi-sub">${T.pdf.maxCurva}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${T.pdf.docasOB}</div>
      <div class="kpi-value">${results.maxDocasOB}</div>
      <div class="kpi-sub">${T.pdf.maxCurva}</div>
    </div>
  </div>

  ${isHybrid ? `<h2>${T.pdf.desgloseOp}</h2><div>${opRowsHtml}</div>` : ''}

  <h2>${T.pdf.recursosTitle}${isSupuestos ? '' : ' — Análisis de Riesgo'}</h2>
  <table>
    <thead><tr>${resourceHeaderHtml}</tr></thead>
    <tbody>${resourceRowsHtml}</tbody>
  </table>
  ${isSupuestos ? `<p style="font-size:10px;color:#6b7280;margin-top:6px">${T.pdf.modoNote} ×${inputs.safetyFactor.toFixed(2)} (+${sfPct}%)</p>` : ''}

  <h2>${T.pdf.vehiculosTitle}</h2>
  <table>
    <thead><tr>
      <th style="${thStyle}">${T.pdf.vehiculo}</th>
      <th style="${thStyle}text-align:center;color:#1d4ed8">${T.pdf.vehicIB}</th>
      <th style="${thStyle}text-align:center;color:#a16207">${T.pdf.vehicOB}</th>
    </tr></thead>
    <tbody>${vehicleRowsHtml}</tbody>
    <tfoot><tr style="background:#f9fafb;font-weight:700">
      <td style="padding:7px 10px">${T.pdf.total}</td>
      <td style="padding:7px 10px;text-align:center;color:#1d4ed8">${results.totalVehicIB.toLocaleString(locale)}</td>
      <td style="padding:7px 10px;text-align:center;color:#a16207">${results.totalVehicOB.toLocaleString(locale)}</td>
    </tr></tfoot>
  </table>

  <p style="margin-top:32px;font-size:9px;color:#9ca3af;text-align:center">
    ${T.footer} · ${T.pdf.generado} ${now}
  </p>
  <script>window.onload=function(){window.print();}</script>
  </body></html>`;

  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); }
}

function TabResultados({ inputs, results, onSave }: {
  inputs: Inputs;
  results: ReturnType<typeof calcular>;
  onSave: (name: string) => void;
}) {
  const t = useT();
  const lang = useContext(LangContext);
  const SL = t.siteLabels;
  const RL = t.risk;
  const sfPct = Math.round((inputs.safetyFactor - 1) * 100);
  const isHybrid = inputs.siteTypes.length > 1;
  const isSupuestos = inputs.facility.mode === 'supuestos';

  return (
    <div className="space-y-6">
      {/* Botón PDF — siempre visible arriba */}
      <div className="flex justify-end">
        <button
          onClick={() => exportResultadosPDF(inputs, results, lang)}
          className="flex items-center gap-2 bg-gray-800 hover:bg-gray-900 text-white text-sm font-semibold rounded-xl px-5 py-2.5 transition-colors shadow"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          {t.resultados.exportarPDF}
        </button>
      </div>

      {/* KPIs principales */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          label={isHybrid ? t.resultados.volumenPeakDayTotal : t.resultados.volumenPeakDay}
          value={results.volumenPeakDay.toLocaleString('es-MX')}
          sub={t.resultados.shipments}
          color="blue"
        />
        <KpiCard label={t.resultados.eclusasRec} value={results.maxEclusas} sub={t.resultados.maxCurvaHoraria} color="green" />
        <KpiCard label={t.resultados.docasIBRec} value={results.maxDocasIB} sub={t.resultados.maxCurvaHoraria} color="blue" />
        <KpiCard label={t.resultados.docasOBRec} value={results.maxDocasOB} sub={t.resultados.maxCurvaHoraria} color="yellow" />
      </div>

      {/* Desglose por operación si es híbrido */}
      {isHybrid && (
        <Card>
          <STitle>{t.resultados.desgloseOp}</STitle>
          <div className={`grid grid-cols-2 md:grid-cols-${Math.min(inputs.siteTypes.length, 4)} gap-4`}>
            {inputs.siteTypes.map((st) => {
              const opRes = results.opResults[st];
              if (!opRes) return null;
              return (
                <div key={st} className={`rounded-xl border p-4 ${OP_BADGE_COLORS[st]}`}>
                  <p className="text-xs font-bold uppercase tracking-wide opacity-70 mb-1">{SL[st]}</p>
                  <p className="text-xl font-bold">{opRes.volumenPeakDay.toLocaleString('es-MX')}</p>
                  <p className="text-xs opacity-60 mt-0.5">{t.resultados.shipmentsPeakDay}</p>
                  <div className="mt-2 text-xs space-y-0.5 opacity-80">
                    <div>IB: <b>{opRes.totalVehicIB.toLocaleString('es-MX')}</b> {t.curva.veh}</div>
                    <div>OB: <b>{opRes.totalVehicOB.toLocaleString('es-MX')}</b> {t.curva.veh}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Tabla de riesgo — columnas adaptadas al modo de nave */}
      <Card>
        <div className="flex items-center justify-between mb-4">
          <STitle>
            {isSupuestos ? t.resultados.recursosNecesarios : t.resultados.tablaRiesgo}
          </STitle>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {isSupuestos && (
              <span className="text-xs bg-amber-50 text-amber-700 border border-amber-100 rounded-full px-3 py-1 font-semibold whitespace-nowrap">
                {t.resultados.modoSupuestosBadge}
              </span>
            )}
            <span className="text-xs bg-blue-50 text-blue-700 border border-blue-100 rounded-full px-3 py-1 font-semibold whitespace-nowrap">
              {t.resultados.buffer} ×{inputs.safetyFactor.toFixed(2)} (+{sfPct}%)
            </span>
          </div>
        </div>

        {isSupuestos && (
          <p className="text-xs text-gray-500 mb-3">
            {t.resultados.sinDisponibles}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b-2 border-gray-200 bg-gray-50">
                <th className="text-left py-3 px-3 text-xs font-bold text-gray-600">{t.resultados.recurso}</th>
                {!isSupuestos && (
                  <th className="text-center py-3 px-3 text-xs font-bold text-gray-600">{t.resultados.disponible}</th>
                )}
                <th className="text-center py-3 px-3 text-xs font-bold text-gray-600">{t.resultados.necesario}</th>
                {!isSupuestos && (
                  <th className="text-center py-3 px-3 text-xs font-bold text-blue-600">{t.resultados.utilizacion}</th>
                )}
                <th className="text-center py-3 px-3 text-xs font-bold text-indigo-600">{t.resultados.conBuffer}</th>
                {!isSupuestos && (
                  <th className="text-center py-3 px-3 text-xs font-bold text-gray-600">{t.resultados.riesgo}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {results.resourceTable.map((row) => (
                <tr key={row.recurso} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="py-3 px-3 text-gray-700 font-medium text-xs">{row.recurso}</td>
                  {!isSupuestos && (
                    <td className="py-3 px-3 text-center text-gray-700">
                      {typeof row.disponible === 'string'
                        ? <span className="text-gray-400 italic text-xs">{row.disponible}</span>
                        : row.disponible}
                    </td>
                  )}
                  <td className="py-3 px-3 text-center text-gray-600">{row.necesario}</td>
                  {!isSupuestos && (
                    <td className="py-3 px-3 text-center">
                      {row.utilizacion > 0 ? (
                        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${utilizBadge(row.utilizacion)}`}>
                          {row.utilizacion.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-gray-300 text-xs">—</span>
                      )}
                    </td>
                  )}
                  <td className="py-3 px-3 text-center font-bold text-indigo-700">{row.necesarioAjustado}</td>
                  {!isSupuestos && (
                    <td className="py-3 px-3 text-center">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${RISK_COLORS[row.risk]}`}>
                        <span className={`w-2 h-2 rounded-full ${RISK_DOTS[row.risk]}`}></span>
                        {RL[row.risk]}
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!isSupuestos && (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1.5">{t.resultados.utilizLegend}</p>
              <div className="flex flex-wrap gap-2 text-xs text-gray-500">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-green-400 inline-block"></span>{t.resultados.holgado}</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-yellow-400 inline-block"></span>{t.resultados.aceptable}</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-orange-400 inline-block"></span>{t.resultados.limite}</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-400 inline-block"></span>{t.resultados.saturado}</span>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1.5">{t.resultados.riesgoLegend}</p>
              <div className="flex flex-wrap gap-2 text-xs text-gray-500">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-green-500 inline-block"></span>{t.resultados.sinRiesgoLeg}</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-yellow-400 inline-block"></span>{t.resultados.bajoLeg}</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-orange-400 inline-block"></span>{t.resultados.moderadoLeg}</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block"></span>{t.resultados.altoLeg}</span>
              </div>
            </div>
          </div>
        )}
      </Card>

      <HealthCheckCard inputs={inputs} results={results} onSave={onSave} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Health Check Card
// ─────────────────────────────────────────────────────────────────────────────
function HealthCheckCard({ inputs, results, onSave }: {
  inputs: Inputs;
  results: ReturnType<typeof calcular>;
  onSave?: (name: string) => void;
}) {
  const t = useT();
  const [studyName, setStudyName] = useState('');
  const checks = getHealthChecks(inputs, results);
  const passed = checks.filter((c) => c.ok).length;
  const score = Math.round((passed / checks.length) * 100);
  const scoreColor = score === 100 ? 'text-green-600' : score >= 70 ? 'text-yellow-600' : 'text-red-600';
  const scoreBg = score === 100 ? 'bg-green-50 border-green-100' : score >= 70 ? 'bg-yellow-50 border-yellow-100' : 'bg-red-50 border-red-100';

  return (
    <Card>
      <div className="flex items-center justify-between mb-4">
        <STitle>{t.health.titulo}</STitle>
        <div className={`flex items-center gap-2 rounded-xl border px-4 py-2 ${scoreBg}`}>
          <span className={`text-2xl font-bold ${scoreColor}`}>{score}%</span>
          <span className="text-xs text-gray-500">{passed}/{checks.length} OK</span>
        </div>
      </div>
      <div className="space-y-1.5 mb-4">
        {checks.map((c, i) => (
          <div key={i} className={`flex items-start justify-between rounded-lg px-3 py-2 text-xs ${c.ok ? 'bg-green-50' : 'bg-red-50'}`}>
            <span className="flex items-center gap-2 font-medium text-gray-700">
              <span className="shrink-0">{c.ok ? '✅' : '❌'}</span>
              {c.label}
            </span>
            <span className={`text-xs ml-2 shrink-0 ${c.ok ? 'text-green-600' : 'text-red-600'}`}>{c.detail}</span>
          </div>
        ))}
      </div>
      {onSave && (
        <div className="space-y-2">
          <input
            type="text"
            placeholder={t.health.nombreEstudio}
            value={studyName}
            onChange={(e) => setStudyName(e.target.value)}
            maxLength={80}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-200 placeholder:text-gray-300"
          />
          <button onClick={() => { onSave(studyName); setStudyName(''); }}
            className={`w-full py-3 rounded-xl font-semibold text-sm transition-all ${
              score >= 70
                ? 'bg-[#3483FA] text-white hover:bg-blue-600 shadow'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}>
            {score === 100 ? t.health.guardar : t.health.guardarIncompleto.replace('{score}', String(score))}
          </button>
        </div>
      )}
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: Estudios
// ─────────────────────────────────────────────────────────────────────────────
function TabEstudios({ studies, onToggleValidated, onDelete, onLoad }: {
  studies: Study[];
  onToggleValidated: (id: string) => void;
  onDelete: (id: string) => void;
  onLoad: (inputs: Inputs) => void;
}) {
  const [filterCountry, setFilterCountry] = useState('');
  const [filterMonth,   setFilterMonth]   = useState('');
  const [filterMode,    setFilterMode]    = useState('');
  const [filterVal,     setFilterVal]     = useState('');

  const t = useT();
  const lang = useContext(LangContext);
  const monthOf = (iso: string) => iso.slice(0, 7);
  const fmtMonth = (ym: string) => {
    const [y, m] = ym.split('-');
    const monthsES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
    const monthsPT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
    const months = lang === 'pt' ? monthsPT : monthsES;
    return `${months[parseInt(m) - 1]} ${y}`;
  };

  const filtered = studies.filter((s) => {
    if (filterCountry && s.country !== filterCountry) return false;
    if (filterMonth   && monthOf(s.savedAt) !== filterMonth) return false;
    if (filterMode    && s.facilityMode !== filterMode) return false;
    if (filterVal === 'yes' && !s.validated) return false;
    if (filterVal === 'no'  && s.validated)  return false;
    return true;
  });

  const allMonths = Array.from(new Set(studies.map((s) => monthOf(s.savedAt)))).sort().reverse();
  const allCountries = Array.from(new Set(studies.map((s) => s.country)));

  type MonthRow = { total: number; supuestos: number; masterplan: number; validated: number };
  const byMonth: Record<string, MonthRow> = {};
  studies.forEach((s) => {
    const k = monthOf(s.savedAt);
    if (!byMonth[k]) byMonth[k] = { total: 0, supuestos: 0, masterplan: 0, validated: 0 };
    byMonth[k].total++;
    byMonth[k][s.facilityMode]++;
    if (s.validated) byMonth[k].validated++;
  });
  const monthKeys = Object.keys(byMonth).sort().reverse();

  const byCountry: Record<string, number> = {};
  studies.forEach((s) => {
    const label = `${countryFlag(s.country)} ${countryLabel(s.country)}`;
    byCountry[label] = (byCountry[label] ?? 0) + 1;
  });

  const exportCSV = () => {
    const headers = ['Nombre','Fecha','País','Tipo sitio','Modo','Peak Day','Éclusas','Docas IB','Docas OB','Buffer','Calidad','Validado'];
    const rows = studies.map((s) => [
      s.studyName,
      new Date(s.savedAt).toLocaleDateString('es-MX'),
      countryLabel(s.country),
      s.siteTypes.join('+'),
      s.facilityMode === 'supuestos' ? 'Inicial' : 'Master Plan',
      s.volumenPeakDay,
      s.maxEclusas,
      s.maxDocasIB,
      s.maxDocasOB,
      `×${s.safetyFactor.toFixed(2)}`,
      `${s.healthScore}%`,
      s.validated ? 'Sí' : 'No',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estudios-patio-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const totalValidated = studies.filter((s) => s.validated).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label={t.estudios.totalEstudios + ' ' + t.misc.estudios} value={studies.length} sub={lang === 'es' ? 'guardados' : 'salvos'} color="blue" />
        <KpiCard label={t.estudios.validadosBadge} value={totalValidated} sub={lang === 'es' ? 'marcados como OK' : 'marcados como OK'} color="green" />
        <KpiCard label={t.estudios.inicial + ' (' + t.estudios.supuestos + ')'}  value={studies.filter(s => s.facilityMode === 'supuestos').length} sub={lang === 'es' ? 'sin nave finalista' : 'sem galpão finalista'} color="gray" />
        <KpiCard label={t.estudios.masterplan} value={studies.filter(s => s.facilityMode === 'masterplan').length} sub={lang === 'es' ? 'nave finalista' : 'galpão finalista'} color="yellow" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <STitle>{t.estudios.reporteMensual}</STitle>
          {monthKeys.length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">{t.estudios.sinEstudios}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b-2 border-gray-200 bg-gray-50">
                    <th className="text-left py-2 px-2 text-gray-600">{t.estudios.mesAnio}</th>
                    <th className="text-center py-2 px-2 text-gray-600">{t.estudios.totalEstudios}</th>
                    <th className="text-center py-2 px-2 text-gray-500">{t.estudios.inicial}</th>
                    <th className="text-center py-2 px-2 text-gray-500">{t.estudios.masterplan}</th>
                    <th className="text-center py-2 px-2 text-green-600">{t.estudios.validadosBadge}</th>
                  </tr>
                </thead>
                <tbody>
                  {monthKeys.map((k) => {
                    const r = byMonth[k];
                    return (
                      <tr key={k} className="border-b border-gray-50 hover:bg-gray-50">
                        <td className="py-2 px-2 font-semibold text-gray-700">{fmtMonth(k)}</td>
                        <td className="py-2 px-2 text-center font-bold text-blue-700">{r.total}</td>
                        <td className="py-2 px-2 text-center text-gray-500">{r.supuestos}</td>
                        <td className="py-2 px-2 text-center text-gray-500">{r.masterplan}</td>
                        <td className="py-2 px-2 text-center">
                          <span className={`font-semibold ${r.validated > 0 ? 'text-green-600' : 'text-gray-300'}`}>{r.validated}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <STitle>🌎 {t.estudios.porPais}</STitle>
          {Object.keys(byCountry).length === 0 ? (
            <p className="text-xs text-gray-400 text-center py-6">{t.estudios.sinEstudios}</p>
          ) : (
            <div className="space-y-2.5">
              {Object.entries(byCountry).sort((a, b) => b[1] - a[1]).map(([label, count]) => {
                const max = Math.max(...Object.values(byCountry));
                return (
                  <div key={label} className="flex items-center gap-3">
                    <span className="text-sm font-medium text-gray-700 w-28 shrink-0">{label}</span>
                    <div className="flex-1 bg-gray-100 rounded-full h-2">
                      <div className="bg-[#3483FA] h-2 rounded-full transition-all" style={{ width: `${(count / max) * 100}%` }} />
                    </div>
                    <span className="text-sm font-bold text-blue-700 w-6 text-right">{count}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <STitle>{t.estudios.titulo}</STitle>
          {studies.length > 0 && (
            <button onClick={exportCSV}
              className="text-xs bg-green-600 text-white rounded-lg px-3 py-2 font-semibold hover:bg-green-700 transition-colors whitespace-nowrap">
              {t.estudios.exportarCSV}
            </button>
          )}
        </div>

        {studies.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            <select value={filterCountry} onChange={(e) => setFilterCountry(e.target.value)}
              className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 text-gray-600 focus:outline-none focus:border-blue-400">
              <option value="">{t.estudios.todos} {t.estudios.porPais}</option>
              {allCountries.map((c) => (
                <option key={c} value={c}>{countryFlag(c as CountryCode)} {countryLabel(c as CountryCode)}</option>
              ))}
            </select>
            <select value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)}
              className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 text-gray-600 focus:outline-none focus:border-blue-400">
              <option value="">Todos los meses</option>
              {allMonths.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
            </select>
            <select value={filterMode} onChange={(e) => setFilterMode(e.target.value)}
              className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 text-gray-600 focus:outline-none focus:border-blue-400">
              <option value="">{t.estudios.todos}</option>
              <option value="supuestos">📐 {t.estudios.inicial}</option>
              <option value="masterplan">📋 {t.estudios.masterplan}</option>
            </select>
            <select value={filterVal} onChange={(e) => setFilterVal(e.target.value)}
              className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 text-gray-600 focus:outline-none focus:border-blue-400">
              <option value="">{t.estudios.todos}</option>
              <option value="yes">✅ {t.estudios.validados}</option>
              <option value="no">⬜ {t.estudios.sinValidar}</option>
            </select>
            {(filterCountry || filterMonth || filterMode || filterVal) && (
              <button onClick={() => { setFilterCountry(''); setFilterMonth(''); setFilterMode(''); setFilterVal(''); }}
                className="text-xs text-gray-400 hover:text-red-500 transition-colors underline">
                {lang === 'es' ? 'Limpiar filtros' : 'Limpar filtros'}
              </button>
            )}
          </div>
        )}

        {studies.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-8">{t.estudios.sinEstudiosDesc}</p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-6">{lang === 'es' ? 'No hay estudios con esos filtros.' : 'Nenhum estudo com esses filtros.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b-2 border-gray-200 bg-gray-50">
                  <th className="text-left py-2 px-2 text-gray-600">{t.estudios.nombre}</th>
                  <th className="text-left py-2 px-2 text-gray-600">{t.estudios.fecha}</th>
                  <th className="text-left py-2 px-2 text-gray-600">{t.config.pais}</th>
                  <th className="text-left py-2 px-2 text-gray-600">{t.estudios.tipoSitio}</th>
                  <th className="text-center py-2 px-2 text-blue-600">{t.estudios.peakDay}</th>
                  <th className="text-center py-2 px-2 text-gray-600">{t.estudios.calidad}</th>
                  <th className="text-center py-2 px-2 text-green-600">OK</th>
                  <th className="text-center py-2 px-2 text-gray-500">{t.estudios.acciones}</th>
                </tr>
              </thead>
              <tbody>
                {[...filtered].reverse().map((s) => {
                  const date = new Date(s.savedAt);
                  const dateStr = `${date.getDate().toString().padStart(2,'0')}/${(date.getMonth()+1).toString().padStart(2,'0')}/${date.getFullYear()}`;
                  const scoreColor = s.healthScore === 100 ? 'text-green-600' : s.healthScore >= 70 ? 'text-yellow-600' : 'text-red-500';
                  return (
                    <tr key={s.id} className={`border-b border-gray-50 hover:bg-gray-50 ${s.validated ? 'bg-green-50/40' : ''}`}>
                      <td className="py-2 px-2 font-semibold text-gray-800 max-w-[160px] truncate" title={s.studyName}>
                        {s.studyName}
                      </td>
                      <td className="py-2 px-2 text-gray-500 whitespace-nowrap">{dateStr}</td>
                      <td className="py-2 px-2 whitespace-nowrap">{countryFlag(s.country)} {countryLabel(s.country)}</td>
                      <td className="py-2 px-2">
                        <span className="text-gray-500">{s.facilityMode === 'supuestos' ? '📐' : '📋'} {s.siteTypes.join('+')}</span>
                      </td>
                      <td className="py-2 px-2 text-center font-semibold text-blue-700">
                        {s.volumenPeakDay.toLocaleString('es-MX')}
                      </td>
                      <td className="py-2 px-2 text-center">
                        <span className={`font-bold ${scoreColor}`}>{s.healthScore}%</span>
                      </td>
                      <td className="py-2 px-2 text-center">
                        <button onClick={() => onToggleValidated(s.id)}
                          title={s.validated ? 'Quitar validación' : 'Marcar como bien ejecutado'}
                          className={`w-6 h-6 rounded-full border-2 flex items-center justify-center mx-auto transition-all text-xs ${
                            s.validated ? 'border-green-500 bg-green-500 text-white' : 'border-gray-300 text-gray-300 hover:border-green-400'
                          }`}>
                          {s.validated ? '✓' : ''}
                        </button>
                      </td>
                      <td className="py-2 px-2">
                        <div className="flex items-center gap-1.5 justify-center">
                          <button onClick={() => { onLoad(s.savedInputs); }}
                            title="Cargar este estudio en la calculadora"
                            className="text-xs bg-blue-50 text-blue-600 rounded-md px-2 py-1 hover:bg-blue-100 transition-colors font-medium whitespace-nowrap">
                            {t.estudios.cargar}
                          </button>
                          <button onClick={() => onDelete(s.id)}
                            title="Eliminar"
                            className="text-gray-300 hover:text-red-400 transition-colors text-sm">✕</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────────────────────
const TABS = [
  { id: 'config',       label: '⚙️ Config' },
  { id: 'nave',         label: '🏗️ Nave' },
  { id: 'vehiculos',    label: '🚛 Vehículos' },
  { id: 'tiempos',      label: '⏱️ Tiempos' },
  { id: 'curva',        label: '📈 Curva Horaria' },
  { id: 'capacidades',  label: '🏭 Capacidades' },
  { id: 'resultados',   label: '📊 Resultados' },
  { id: 'estudios',     label: '📋 Estudios' },
] as const;

type TabId = typeof TABS[number]['id'];

export default function Home() {
  const [inputs, setInputs] = useState<Inputs>(DEFAULT_INPUTS);
  const [activeTab, setActiveTab] = useState<TabId>('config');
  const [lang, setLang] = useState<Lang>('es');
  const results = useMemo(() => calcular(inputs), [inputs]);
  const { studies, addStudy, toggleValidated, deleteStudy } = useStudies();
  const T = TRANSLATIONS[lang];

  const DYNAMIC_TABS = [
    { id: 'config',       label: T.tabs.config },
    { id: 'nave',         label: T.tabs.nave },
    { id: 'vehiculos',    label: T.tabs.vehiculos },
    { id: 'tiempos',      label: T.tabs.tiempos },
    { id: 'curva',        label: T.tabs.curva },
    { id: 'capacidades',  label: T.tabs.capacidades },
    { id: 'resultados',   label: T.tabs.resultados },
    { id: 'estudios',     label: T.tabs.estudios },
  ] as const;

  return (
    <LangContext.Provider value={lang}>
    <div className="min-h-screen bg-gray-50">
      <header className="bg-[#FFE600] shadow-sm sticky top-0 z-10">
        <div className="mx-auto max-w-7xl px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-[#3483FA] rounded-lg flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 11h.01M12 11h.01M15 11h.01M4 19h16a2 2 0 002-2V7a2 2 0 00-2-2H4a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            </div>
            <div>
              <h1 className="text-base font-bold text-gray-900 leading-tight">{T.appTitle}</h1>
              <p className="text-xs text-gray-700">{T.appSubtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {/* Language toggle */}
            <button
              onClick={() => setLang(lang === 'es' ? 'pt' : 'es')}
              className="flex items-center gap-1.5 text-xs bg-white border border-gray-300 rounded-full px-3 py-1.5 font-semibold text-gray-700 hover:bg-gray-50 hover:border-gray-400 transition-all shadow-sm"
              title={lang === 'es' ? 'Cambiar a Português' : 'Cambiar para Espanhol'}
            >
              <span>{lang === 'es' ? '🇧🇷' : '🇲🇽'}</span>
              <span>{lang === 'es' ? 'PT' : 'ES'}</span>
            </button>
            <span className="text-xs bg-white/60 rounded-full px-3 py-1 font-medium text-gray-700">
              {countryFlag(inputs.country)} {countryLabel(inputs.country)}
            </span>
            <span className="text-xs bg-white/60 rounded-full px-3 py-1 font-medium text-gray-700">
              {inputs.siteTypes.map((s) => T.siteLabels[s]).join(' + ')}
            </span>
            <span className="text-xs bg-white/60 rounded-full px-3 py-1 font-bold text-gray-800">
              {results.volumenPeakDay.toLocaleString('es-MX')} SIs peak
            </span>
            <span className="text-xs bg-white/60 rounded-full px-3 py-1 font-medium text-gray-700">
              📋 {studies.length} {T.misc.estudios}
            </span>
          </div>
        </div>
      </header>

      <div className="bg-white border-b border-gray-200 sticky top-[60px] z-10">
        <div className="mx-auto max-w-7xl px-4 flex overflow-x-auto gap-1 py-2">
          {DYNAMIC_TABS.map((tab) => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id as TabId)}
              className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                activeTab === tab.id
                  ? 'bg-[#3483FA] text-white shadow'
                  : 'text-gray-500 hover:text-gray-800 hover:bg-gray-100'
              }`}>
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-6">
        {activeTab === 'config'      && <TabConfig inputs={inputs} setInputs={setInputs} results={results} />}
        {activeTab === 'vehiculos'   && <TabVehiculos inputs={inputs} setInputs={setInputs} results={results} />}
        {activeTab === 'tiempos'     && <TabTiempos inputs={inputs} setInputs={setInputs} />}
        {activeTab === 'curva'       && <TabCurva inputs={inputs} setInputs={setInputs} results={results} />}
        {activeTab === 'capacidades' && <TabCapacidades results={results} siteTypes={inputs.siteTypes} />}
        {activeTab === 'nave'        && <TabNave inputs={inputs} setInputs={setInputs} />}
        {activeTab === 'resultados'  && (
          <TabResultados
            inputs={inputs}
            results={results}
            onSave={(name) => { addStudy(inputs, results, name); setActiveTab('estudios'); }}
          />
        )}
        {activeTab === 'estudios'    && (
          <TabEstudios
            studies={studies}
            onToggleValidated={toggleValidated}
            onDelete={deleteStudy}
            onLoad={(savedInputs) => { setInputs(savedInputs); setActiveTab('config'); }}
          />
        )}
      </main>

      <footer className="mt-10 pb-6 text-center text-xs text-gray-400">
        {T.footer} · {new Date().getFullYear()}
      </footer>
    </div>
    </LangContext.Provider>
  );
}
