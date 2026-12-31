import { describe, expect, it } from 'vitest';
import { findAddresses } from '../../src/detect/addresses';
import { findCompanies } from '../../src/detect/companies';
import { findHindiAddresses } from '../../src/detect/hindiDetails';
import { findHindiNames } from '../../src/detect/hindiNames';
import { findIntlAddresses } from '../../src/detect/intlAddresses';
import { findMatches } from '../../src/detect/match';

// "When you close the file, the app lets go of it and of everything it worked
// out from it." So nothing found on a page may be kept once its rules are done.
describe('what was found on a page', () => {
  const text = 'Employer: Globex Trading Ltd\nAddress: 12 Lake Road, Pune 411001\nनाम: रमेश गहलोत';

  it.each(Object.entries({ findAddresses, findCompanies, findHindiAddresses, findHindiNames, findIntlAddresses }))('%s is shared by the rules, then let go', (_name, find) => {
    const during = find(text);
    expect(find(text)).toBe(during);
    findMatches(text);
    const after = find(text);
    expect(after).toEqual(during);
    expect(after).not.toBe(during);
  });
});
