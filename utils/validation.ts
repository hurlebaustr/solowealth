export const parseFiniteNumberInput = (value: string): number | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
};

export const parseNonNegativeAmount = (value: string): number | null => {
  const parsed = parseFiniteNumberInput(value);
  if (parsed === null || parsed < 0) return null;
  return parsed;
};

export const parsePositiveAmount = (value: string): number | null => {
  const parsed = parseFiniteNumberInput(value);
  if (parsed === null || parsed <= 0) return null;
  return parsed;
};
