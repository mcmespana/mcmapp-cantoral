export function aplicarCorrecciones(cho, cs) {
    let lineas = cho.split('\n');
    for (const c of cs) {
        const busca = c.find.trimEnd();
        lineas = lineas.flatMap((l) => (l.trimEnd() !== busca ? [l] : c.replace === '' ? [] : c.replace.split('\n')));
    }
    return lineas.join('\n');
}
