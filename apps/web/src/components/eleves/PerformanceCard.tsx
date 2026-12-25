import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { usePerformanceEleve } from '@/lib/queries';
import { formatDecimal } from '@/lib/format';
import { Card, EmptyState, ErrorState, Skeleton } from '@/components/ui';

const AXE = {
  tickLine: false,
  axisLine: false,
  tick: { fill: 'var(--muted)', fontSize: 11 },
} as const;

const STYLE_BULLE = {
  background: 'var(--surface)',
  border: '1px solid var(--line)',
  borderRadius: 8,
  fontSize: 12,
  color: 'var(--ink)',
  boxShadow: 'none',
} as const;

/** Courbe de performance : moyenne générale de l'élève par période face à la classe. */
export function PerformanceCard({ eleveId }: { eleveId: string }) {
  const requete = usePerformanceEleve(eleveId);
  const points = requete.data?.points ?? [];
  const aDesMoyennes = points.some((p) => p.moyenneEleve !== null || p.moyenneClasse !== null);

  return (
    <Card
      title="Courbe de performance"
      description="Moyenne générale de l’élève comparée à la moyenne de la classe, période par période."
    >
      {requete.isLoading ? (
        <Skeleton className="h-[240px]" />
      ) : requete.isError ? (
        <ErrorState message="Courbe de performance indisponible." onRetry={() => void requete.refetch()} />
      ) : points.length === 0 || !aDesMoyennes ? (
        <EmptyState
          icon={TrendingUp}
          title="Aucune moyenne disponible"
          description="Les courbes apparaîtront dès que des notes seront saisies pour une période."
        />
      ) : (
        <div className="h-[240px] w-full" role="img" aria-label="Courbe des moyennes par période : élève et classe">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 12, left: -24, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 3" />
              <XAxis dataKey="nom" {...AXE} />
              <YAxis domain={[0, 20]} width={44} {...AXE} />
              <Tooltip
                contentStyle={STYLE_BULLE}
                labelStyle={{ color: 'var(--ink)', fontWeight: 600 }}
                itemStyle={{ color: 'var(--ink-2)' }}
                formatter={(valeur: unknown) => (typeof valeur === 'number' ? formatDecimal(valeur) : '—')}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line
                type="monotone"
                dataKey="moyenneEleve"
                name="Élève"
                stroke="var(--accent)"
                strokeWidth={2}
                dot={{ r: 3 }}
                activeDot={{ r: 4 }}
                connectNulls
              />
              <Line
                type="monotone"
                dataKey="moyenneClasse"
                name="Classe"
                stroke="var(--muted)"
                strokeWidth={2}
                strokeDasharray="4 3"
                dot={{ r: 3 }}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
