import type { Account } from './types';

export function wealth(accounts: Account[], potsSaved: number | null) {
  const gifts = accounts.filter((a) => a.gift).reduce((n, a) => n + a.balance, 0);
  const cash = accounts.filter((a) => !a.gift).reduce((n, a) => n + a.balance, 0);
  const total = cash + gifts;
  return {
    total, cash, gifts,
    earmarked: potsSaved,
    free: potsSaved === null ? null : total - potsSaved,
  };
}
