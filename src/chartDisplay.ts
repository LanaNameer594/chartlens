export function createChartValueFormatter(
    values: number[]
): Intl.NumberFormat {
    const distinctValues = [
        ...new Set([
            0,
            ...values.filter(Number.isFinite)
        ])
    ];

    for (let decimals = 1; decimals <= 8; decimals++) {
        const formatter = new Intl.NumberFormat("en-US", {
            maximumFractionDigits: decimals
        });

        const displayedValues = new Set(
            distinctValues.map((value) =>
                formatter.format(value)
            )
        );

        if (
            displayedValues.size === distinctValues.length
        ) {
            return formatter;
        }
    }

    return new Intl.NumberFormat("en-US", {
        maximumFractionDigits: 8
    });
}

export function formatExaggerationFactor(
    factor: number
): string {
    return new Intl.NumberFormat("en-US", {
        maximumFractionDigits: factor >= 10 ? 0 : 1
    }).format(factor);
}