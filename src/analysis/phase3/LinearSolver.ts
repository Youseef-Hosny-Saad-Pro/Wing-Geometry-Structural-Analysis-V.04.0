/**
 * Solves dense linear system A * x = b using Gaussian elimination with scaled partial pivoting.
 * Throws explicit diagnostic error if system is singular or non-finite.
 */
export function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  if (n === 0) return [];
  if (A.length !== n) {
    throw new Error(`Matrix dimension mismatch: ${A.length} rows vs ${n} RHS entries.`);
  }

  const M = A.map((row, i) => {
    if (row.length !== n) {
      throw new Error(`Matrix row ${i} length ${row.length} != ${n}.`);
    }
    return [...row, b[i]];
  });

  // Compute max magnitude for relative singularity detection
  let maxNorm = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const av = Math.abs(M[i][j]);
      if (!Number.isFinite(av)) {
        throw new Error('Non-finite matrix entry encountered in linear solver.');
      }
      if (av > maxNorm) maxNorm = av;
    }
  }
  if (maxNorm <= 0) {
    throw new Error('Zero coefficient matrix cannot be solved.');
  }

  for (let k = 0; k < n; k++) {
    // Partial pivoting with row scaling
    let bestRow = k;
    let bestScore = -1;
    for (let i = k; i < n; i++) {
      let rowMax = 0;
      for (let j = k; j < n; j++) {
        rowMax = Math.max(rowMax, Math.abs(M[i][j]));
      }
      if (rowMax === 0) continue;
      const score = Math.abs(M[i][k]) / rowMax;
      if (score > bestScore) {
        bestScore = score;
        bestRow = i;
      }
    }

    if (bestRow !== k) {
      const tmp = M[k];
      M[k] = M[bestRow];
      M[bestRow] = tmp;
    }

    const pivot = M[k][k];
    if (!Number.isFinite(pivot) || Math.abs(pivot) <= 1e-14 * maxNorm) {
      throw new Error(`Singular or ill-conditioned linear system at pivot ${k} (pivot=${pivot}).`);
    }

    for (let i = k + 1; i < n; i++) {
      const factor = M[i][k] / pivot;
      if (factor === 0) continue;
      M[i][k] = 0;
      for (let j = k + 1; j <= n; j++) {
        M[i][j] -= factor * M[k][j];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= M[i][j] * x[j];
    }
    const val = sum / M[i][i];
    if (!Number.isFinite(val)) {
      throw new Error('Back-substitution produced non-finite value.');
    }
    x[i] = val;
  }

  return x;
}
