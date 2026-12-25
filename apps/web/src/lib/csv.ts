/**
 * Export CSV côté client : séparateur « ; », BOM UTF-8 (Excel français),
 * guillemets échappés. Télécharge un fichier via un lien temporaire.
 */
export type ValeurCsv = string | number | boolean | null | undefined;

function echapperCsv(valeur: ValeurCsv): string {
  if (valeur === null || valeur === undefined) return '';
  const texte = typeof valeur === 'number' ? String(Math.round(valeur * 100) / 100).replace('.', ',') : String(valeur);
  return /[";\r\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
}

export function telechargerCsv(nomFichier: string, entetes: readonly string[], lignes: ReadonlyArray<ReadonlyArray<ValeurCsv>>): void {
  const contenu = [entetes, ...lignes].map((ligne) => ligne.map(echapperCsv).join(';')).join('\r\n');
  const blob = new Blob([`\ufeff${contenu}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nomFichier.endsWith('.csv') ? nomFichier : `${nomFichier}.csv`;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  URL.revokeObjectURL(url);
}
