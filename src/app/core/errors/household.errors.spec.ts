import { getErrorMessage } from '@core/utils/error-message.utils';

import { HouseholdError, isHouseholdError } from './household.errors';

describe('household.errors', () => {
  it('identifies household errors and exposes the French message', () => {
    const error = new HouseholdError('Foyer non initialisé');

    expect(isHouseholdError(error)).toBe(true);
    expect(isHouseholdError(new Error('Foyer non initialisé'))).toBe(false);
    expect(getErrorMessage(error)).toBe('Foyer non initialisé');
  });
});
