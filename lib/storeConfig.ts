export const STORE_CONFIG = {
  name: 'Fahim Shop',
  shortMark: 'F',
  tagline: 'Mobile & Electronics Showroom',
  address: 'Main Market, Bangladesh',
  helpline: '01700-000000',
  currencySymbol: '৳',
  currencyAscii: 'Tk. ',
} as const;

export const getLocalToday = (): string => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const addMonthsToDate = (dateStr: string, monthsToAdd: number): string => {
  const base = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setMonth(fallback.getMonth() + monthsToAdd);
    return `${fallback.getFullYear()}-${String(fallback.getMonth() + 1).padStart(2, '0')}-${String(fallback.getDate()).padStart(2, '0')}`;
  }
  const day = base.getDate();
  base.setDate(1);
  base.setMonth(base.getMonth() + monthsToAdd);
  const lastDayOfTargetMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  base.setDate(Math.min(day, lastDayOfTargetMonth));
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
};

export const formatCurrency = (amount?: number): string => {
  const safe = Number(amount) || 0;
  return `${STORE_CONFIG.currencySymbol}${Math.round(safe).toLocaleString()}`;
};
