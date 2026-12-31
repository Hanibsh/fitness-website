// The ranges printed on the pictures (components/BodyFatChart.jsx); `value` is the middle.
export const bodyFatRanges = {
  male: [
    { label: '4-5%', value: 4.5 },
    { label: '6-8%', value: 7 },
    { label: '9-11%', value: 10 },
    { label: '12-14%', value: 13 },
    { label: '15-17%', value: 16 },
    { label: '18-20%', value: 19 },
    { label: '21-24%', value: 22.5 },
    { label: '25-29%', value: 27 },
    { label: '30-34%', value: 32 },
    { label: '35-40%', value: 37.5 },
  ],
  female: [
    { label: '10-12%', value: 11 },
    { label: '13-15%', value: 14 },
    { label: '16-18%', value: 17 },
    { label: '19-21%', value: 20 },
    { label: '22-24%', value: 23 },
    { label: '25-28%', value: 26.5 },
    { label: '29-32%', value: 30.5 },
    { label: '33-37%', value: 35 },
    { label: '38-42%', value: 40 },
    { label: '43-48%+', value: 45.5 },
  ],
}

export const bodyFatBounds = {
  male: { min: 4, max: 65, default: 20 },
  female: { min: 4, max: 65, default: 24 },
}

export function nearestBodyFatLabel(sex, value) {
  return bodyFatRanges[sex].reduce((best, r) => Math.abs(r.value - value) < Math.abs(best.value - value) ? r : best).label
}
