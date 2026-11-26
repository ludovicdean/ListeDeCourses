export class HouseholdError extends Error {
  override readonly name = 'HouseholdError';

  constructor(message: string) {
    super(message);
  }
}

export function isHouseholdError(error: unknown): error is HouseholdError {
  return error instanceof HouseholdError;
}
