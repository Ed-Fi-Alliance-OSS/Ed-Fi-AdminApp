import 'reflect-metadata';
import {
  ASSESSMENTS_TEMPLATE,
  TEMPLATE_SHEETS,
  findColumnIndex,
  findDescriptorColumnIndex,
  listAssessments,
  sameName,
} from '../index';

const table = (columns: string[], ...rows: string[][]) => ({ columns, rows });

describe('the assessments template', () => {
  it('names the sheets and the columns that are read', () => {
    expect(TEMPLATE_SHEETS).toEqual([
      'Product',
      'Assessments',
      'ElementDefinitions',
      'EnumerationDefinitions',
      'EnumerationItems',
    ]);
    expect(ASSESSMENTS_TEMPLATE).toEqual({
      Assessments: ['Assessment Type'],
      ElementDefinitions: [
        'Assessment Type',
        'Element',
        'Data Type',
        'Ed-Fi ODS/API Element Complete Name',
      ],
    });
  });

  it('compares names ignoring case and outer spaces', () => {
    expect(sameName('ELA ', 'ela')).toBe(true);
    expect(sameName('ELA', 'Math')).toBe(false);
  });

  it.each(['Reading\nGrade 3', 'Reading\r\nGrade 3', 'Reading  Grade 3', 'reading \t grade 3 '])(
    'compares names ignoring how inner whitespace is written, as in %j',
    (name) => expect(sameName(name, 'Reading Grade 3')).toBe(true),
  );

  it('keeps words apart and the spelling of the listed names', () => {
    expect(sameName('Reading Grade', 'ReadingGrade')).toBe(false);
    expect(
      listAssessments({ Assessments: table(['Assessment Type'], ['Reading\nGrade 3']) }),
    ).toEqual(['Reading\nGrade 3']);
  });

  it('finds a column whose header has a line break', () =>
    expect(findColumnIndex(table(['x', 'Assessment\r\nType']), 'Assessment Type')).toBe(1));

  it('finds the first column with the name, ignoring case and outer spaces', () =>
    expect(findColumnIndex(table(['x', ' data TYPE ', 'Data Type']), 'Data Type')).toBe(1));

  it('returns -1 for a column that is not there', () =>
    expect(findColumnIndex(table(['x']), 'Data Type')).toBe(-1));

  it('finds the descriptor column only when the header after the Ed-Fi name is blank', () => {
    const name = 'Ed-Fi ODS/API Element Complete Name';
    expect(findDescriptorColumnIndex(table(['Element', name, '']))).toBe(2);
    expect(findDescriptorColumnIndex(table(['Element', name, 'Notes']))).toBe(-1);
    expect(findDescriptorColumnIndex(table(['Element', name]))).toBe(-1);
    expect(findDescriptorColumnIndex(table(['', 'Element']))).toBe(-1);
  });

  it('lists assessments in sheet order, trimmed, skipping rows without a name', () =>
    expect(
      listAssessments({
        Assessments: table(
          ['Description', 'Assessment Type'],
          ['a', ' ELA '],
          ['note', ''],
          ['b', 'Math'],
        ),
      }),
    ).toEqual(['ELA', 'Math']));

  it('keeps repeated names and skips rows that stop before the column', () =>
    expect(
      listAssessments({
        Assessments: table(['Description', 'Assessment Type'], ['a', 'ELA'], ['b'], ['c', 'ELA']),
      }),
    ).toEqual(['ELA', 'ELA']));

  it('lists nothing without the sheet', () => expect(listAssessments({})).toEqual([]));
});
