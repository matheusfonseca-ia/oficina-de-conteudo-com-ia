// The day on this computer, 'AAAA-MM-DD'. toISOString() gives the one of London: from 21h on, in Brazil, that is already tomorrow.
export const diaLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Two moments (ms) that are the same date, for who may not keep the milliseconds.
export const mesmaData = (a, b) => Math.abs(a - b) < 1000;
