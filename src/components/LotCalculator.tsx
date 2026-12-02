import { useState } from 'react';
import type { TradePlan } from '../../server/types.ts';
import { formatIdr } from '../utils/formatters.ts';

interface LotCalculatorProps {
  ticker: string;
  currentPrice: number;
  tradePlan: TradePlan;
  isIndex: boolean;
}

export function LotCalculator({ ticker, currentPrice, tradePlan, isIndex }: LotCalculatorProps) {
  const [capital, setCapital] = useState<number>(50_000_000);
  const [riskPct, setRiskPct] = useState<number>(1.5);

  const entryPrice = Math.max(1, Math.round((tradePlan.entryLow + tradePlan.entryHigh) / 2) || currentPrice);
  const riskPerShare = Math.max(1, Math.abs(entryPrice - tradePlan.stopLoss));
  const maxRiskIdr = Math.max(0, (capital * riskPct) / 100);
  const sharesByRisk = Math.floor(maxRiskIdr / riskPerShare);
  const maxAffordableShares = Math.floor(capital / entryPrice);
  const optimalShares = Math.min(sharesByRisk, maxAffordableShares);
  const lots = isIndex ? 0 : Math.max(0, Math.floor(optimalShares / 100));
  const positionValue = lots * 100 * entryPrice;
  const maxLossIdr = lots * 100 * riskPerShare;
  const estProfitTp1 = lots * 100 * Math.abs(tradePlan.tp1 - entryPrice);
  const estProfitTp2 = lots * 100 * Math.abs(tradePlan.tp2 - entryPrice);

  if (isIndex) {
    return (
      <div className="rounded-lg border border-slate-800 bg-[#111827] p-5">
        <h3 className="text-sm font-semibold text-slate-100">Kalkulator Lot & Risiko BEI</h3>
        <p className="mt-2 text-xs text-slate-400">
          IHSG (^JKSE) merupakan indeks komposit acuan pasar. Pilih salah satu emiten saham di daftar pantau sebelah kiri untuk menghitung alokasi lot dan manajemen risiko.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-800 bg-[#111827] p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">
          Kalkulator Lot & Manajemen Risiko ({ticker})
        </h3>
        <span className="text-xs text-slate-400">1 Lot = 100 Lembar Saham BEI</span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs text-slate-400">Modal Trading (Rp)</span>
          <input
            type="number"
            min={100000}
            step={1000000}
            value={capital}
            onChange={(e) => setCapital(Math.max(0, Number(e.target.value)))}
            className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-sm tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-xs text-slate-400">Risiko Maksimal per Trade (%)</span>
          <input
            type="number"
            min={0.25}
            max={10}
            step={0.25}
            value={riskPct}
            onChange={(e) => setRiskPct(Math.max(0.1, Math.min(20, Number(e.target.value))))}
            className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-sm tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </label>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-800 pt-4 sm:grid-cols-4">
        <div>
          <div className="text-xs text-slate-400">Ukuran Posisi</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-100">
            {lots.toLocaleString('id-ID')} Lot
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
            {formatIdr(positionValue)}
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-400">Risiko Stop Loss</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-rose-400">
            -{formatIdr(maxLossIdr)}
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
            SL {formatIdr(tradePlan.stopLoss)}
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-400">Estimasi TP1</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-400">
            +{formatIdr(estProfitTp1)}
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
            R:R 1:{tradePlan.riskReward1.toFixed(2)}
          </div>
        </div>

        <div>
          <div className="text-xs text-slate-400">Estimasi TP2</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-emerald-400">
            +{formatIdr(estProfitTp2)}
          </div>
          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
            R:R 1:{tradePlan.riskReward2.toFixed(2)}
          </div>
        </div>
      </div>
    </div>
  );
}
