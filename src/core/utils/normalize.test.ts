import { normalizePersonName, normalizeText, splitDoctorName } from './normalize';

describe('normalizeText', () => {
  it.each([
    ['  Paquete 4 ', 'PAQUETE 4'],
    ['PAQUETE 4 +MA', 'PAQUETE 4 + MA'],
    ['PAQ 4+ MA', 'PAQ 4 + MA'],
    ['Técnico', 'TECNICO'],
    ['DR SERGIO  MEDRANO', 'DR SERGIO MEDRANO'],
    ['Dra. Jazmín Cárdenas', 'DRA JAZMIN CARDENAS'],
    [0, '0'],
    [null, ''],
    [undefined, ''],
  ])('%j → %j', (input, expected) => {
    expect(normalizeText(input)).toBe(expected);
  });
});

describe('splitDoctorName', () => {
  it('separa el título', () => {
    expect(splitDoctorName('Dra. Mireya Cárdenas')).toEqual({ titulo: 'Dra', nombreNorm: 'MIREYA CARDENAS' });
    expect(splitDoctorName('DR MEDRANO')).toEqual({ titulo: 'Dr', nombreNorm: 'MEDRANO' });
  });

  it('no confunde nombres que empiezan con "DR"', () => {
    expect(splitDoctorName('DRAGO PEREZ')).toEqual({ titulo: null, nombreNorm: 'DRAGO PEREZ' });
  });

  it('normalizePersonName omite el título', () => {
    expect(normalizePersonName('LETICIA ROBLEDO ')).toBe('LETICIA ROBLEDO');
    expect(normalizePersonName('DR LETICIA ROBLEDO')).toBe('LETICIA ROBLEDO');
  });
});
