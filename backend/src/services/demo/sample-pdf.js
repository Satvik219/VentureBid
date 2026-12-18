// Demo PDFs generated hain, isliye seed kisi real founder ke private data par depend nahi karta.
const ascii = (value) =>
  value
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/ +/g, ' ')
    .trim();
const escaped = (value) => value.replace(/[\\()]/g, '\\$&');
function wrap(value) {
  const lines = [];
  let line = '';
  for (const word of ascii(value).split(' ')) {
    if (line.length + word.length > 80) {
      lines.push(line);
      line = '';
    }
    line += (line ? ' ' : '') + word;
  }
  lines.push(line);
  return lines;
}

export function samplePdf(pages) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' +
      pages.length +
      ' /Kids [' +
      pages.map((_, i) => 4 + i * 2 + ' 0 R').join(' ') +
      '] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (const [index, paragraphs] of pages.entries()) {
    const stream = paragraphs.length
      ? 'BT /F1 12 Tf 48 740 Td 17 TL ' +
        paragraphs
          .flatMap(wrap)
          .map((line) => '(' + escaped(line) + ') Tj T*')
          .join('\n') +
        ' ET'
      : '';
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ' +
        (5 + index * 2) +
        ' 0 R >>',
      '<< /Length ' + Buffer.byteLength(stream) + ' >>\nstream\n' + stream + '\nendstream',
    );
  }
  let result = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((content, index) => {
    offsets.push(Buffer.byteLength(result));
    result += index + 1 + ' 0 obj\n' + content + '\nendobj\n';
  });
  const xref = Buffer.byteLength(result);
  result += 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n';
  result += offsets
    .slice(1)
    .map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n')
    .join('');
  result +=
    'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(result, 'utf8');
}
