"""Simulador de circuitos cuánticos por vector de estado.

Convención de qubits
--------------------
El estado se representa internamente como un tensor de forma ``(2,) * n``,
donde el eje ``q`` corresponde al qubit ``q``. En las cadenas de bits que
se devuelven (p. ej. en ``counts``), el qubit 0 es el carácter de la
izquierda: ``"q0 q1 q2 ..."``.
"""

from __future__ import annotations

from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

from . import gates


def _controlled(matrix: np.ndarray, num_controls: int) -> np.ndarray:
    """Construye la versión controlada de ``matrix`` con ``num_controls``
    qubits de control (todos deben valer 1 para que se aplique)."""
    k = matrix.shape[0]
    total = k * (2 ** num_controls)
    full = np.eye(total, dtype=complex)
    full[total - k :, total - k :] = matrix
    return full


class QuantumCircuit:
    """Circuito cuántico: una secuencia de operaciones sobre ``n`` qubits."""

    def __init__(self, num_qubits: int) -> None:
        if num_qubits < 1:
            raise ValueError("num_qubits debe ser >= 1")
        self.num_qubits = num_qubits
        # Cada op: (matriz_unitaria, tupla_de_qubits_ordenados)
        self._ops: List[Tuple[np.ndarray, Tuple[int, ...]]] = []

    # ----- registro de operaciones -------------------------------------
    def _check(self, *qubits: int) -> None:
        for q in qubits:
            if not 0 <= q < self.num_qubits:
                raise ValueError(f"qubit {q} fuera de rango [0,{self.num_qubits})")
        if len(set(qubits)) != len(qubits):
            raise ValueError("qubits repetidos en la misma operación")

    def _add(self, matrix: np.ndarray, qubits: Tuple[int, ...]) -> "QuantumCircuit":
        self._check(*qubits)
        self._ops.append((matrix, qubits))
        return self

    # ----- puertas de un qubit -----------------------------------------
    def _single(self, name: str, q: int) -> "QuantumCircuit":
        return self._add(gates.SINGLE_QUBIT_GATES[name], (q,))

    def i(self, q: int) -> "QuantumCircuit":
        return self._single("I", q)

    def x(self, q: int) -> "QuantumCircuit":
        return self._single("X", q)

    def y(self, q: int) -> "QuantumCircuit":
        return self._single("Y", q)

    def z(self, q: int) -> "QuantumCircuit":
        return self._single("Z", q)

    def h(self, q: int) -> "QuantumCircuit":
        return self._single("H", q)

    def s(self, q: int) -> "QuantumCircuit":
        return self._single("S", q)

    def sdg(self, q: int) -> "QuantumCircuit":
        return self._single("SDG", q)

    def t(self, q: int) -> "QuantumCircuit":
        return self._single("T", q)

    def tdg(self, q: int) -> "QuantumCircuit":
        return self._single("TDG", q)

    def rx(self, theta: float, q: int) -> "QuantumCircuit":
        return self._add(gates.rx(theta), (q,))

    def ry(self, theta: float, q: int) -> "QuantumCircuit":
        return self._add(gates.ry(theta), (q,))

    def rz(self, theta: float, q: int) -> "QuantumCircuit":
        return self._add(gates.rz(theta), (q,))

    def phase(self, lam: float, q: int) -> "QuantumCircuit":
        return self._add(gates.phase(lam), (q,))

    def u(self, theta: float, phi: float, lam: float, q: int) -> "QuantumCircuit":
        return self._add(gates.u(theta, phi, lam), (q,))

    def unitary(self, matrix: np.ndarray, qubits: Sequence[int]) -> "QuantumCircuit":
        """Aplica una matriz unitaria arbitraria sobre ``qubits``."""
        m = np.asarray(matrix, dtype=complex)
        if m.shape != (2 ** len(qubits),) * 2:
            raise ValueError("dimensión de la matriz incompatible con los qubits")
        return self._add(m, tuple(qubits))

    # ----- puertas de varios qubits ------------------------------------
    def cx(self, control: int, target: int) -> "QuantumCircuit":
        return self._add(_controlled(gates.X, 1), (control, target))

    cnot = cx

    def cy(self, control: int, target: int) -> "QuantumCircuit":
        return self._add(_controlled(gates.Y, 1), (control, target))

    def cz(self, control: int, target: int) -> "QuantumCircuit":
        return self._add(_controlled(gates.Z, 1), (control, target))

    def crx(self, theta: float, control: int, target: int) -> "QuantumCircuit":
        return self._add(_controlled(gates.rx(theta), 1), (control, target))

    def cry(self, theta: float, control: int, target: int) -> "QuantumCircuit":
        return self._add(_controlled(gates.ry(theta), 1), (control, target))

    def crz(self, theta: float, control: int, target: int) -> "QuantumCircuit":
        return self._add(_controlled(gates.rz(theta), 1), (control, target))

    def ccx(self, c1: int, c2: int, target: int) -> "QuantumCircuit":
        """Puerta Toffoli (CCNOT)."""
        return self._add(_controlled(gates.X, 2), (c1, c2, target))

    toffoli = ccx

    def swap(self, q1: int, q2: int) -> "QuantumCircuit":
        m = np.array(
            [
                [1, 0, 0, 0],
                [0, 0, 1, 0],
                [0, 1, 0, 0],
                [0, 0, 0, 1],
            ],
            dtype=complex,
        )
        return self._add(m, (q1, q2))

    def controlled(
        self, matrix: np.ndarray, controls: Sequence[int], targets: Sequence[int]
    ) -> "QuantumCircuit":
        """Versión controlada genérica de una unitaria arbitraria."""
        m = _controlled(np.asarray(matrix, dtype=complex), len(controls))
        return self._add(m, tuple(controls) + tuple(targets))

    # ----- simulación ---------------------------------------------------
    def statevector(self, initial: Optional[np.ndarray] = None) -> np.ndarray:
        """Devuelve el vector de estado final (array 1D de tamaño 2**n)."""
        n = self.num_qubits
        if initial is None:
            state = np.zeros(2 ** n, dtype=complex)
            state[0] = 1.0
        else:
            state = np.asarray(initial, dtype=complex).copy()
            if state.shape != (2 ** n,):
                raise ValueError("dimensión del estado inicial incorrecta")
        state = state.reshape((2,) * n)

        for matrix, qubits in self._ops:
            k = len(qubits)
            # Lleva los ejes objetivo al frente.
            rest = [ax for ax in range(n) if ax not in qubits]
            state = np.transpose(state, list(qubits) + rest)
            state = state.reshape(2 ** k, -1)
            state = matrix @ state
            state = state.reshape((2,) * k + tuple(2 for _ in rest))
            # Deshace la permutación.
            inv = np.argsort(list(qubits) + rest)
            state = np.transpose(state, inv)

        return state.reshape(-1)

    def probabilities(self, initial: Optional[np.ndarray] = None) -> np.ndarray:
        """Distribución de probabilidad sobre los 2**n estados base."""
        sv = self.statevector(initial)
        return np.abs(sv) ** 2

    def _bitstring(self, index: int) -> str:
        # qubit 0 a la izquierda
        return format(index, f"0{self.num_qubits}b")

    def measure_all(
        self,
        shots: int = 1024,
        seed: Optional[int] = None,
        initial: Optional[np.ndarray] = None,
    ) -> Dict[str, int]:
        """Muestrea ``shots`` medidas en la base computacional.

        Devuelve un diccionario ``{cadena_de_bits: conteo}``.
        """
        probs = self.probabilities(initial)
        rng = np.random.default_rng(seed)
        outcomes = rng.choice(len(probs), size=shots, p=probs)
        counts: Dict[str, int] = {}
        for o in outcomes:
            key = self._bitstring(int(o))
            counts[key] = counts.get(key, 0) + 1
        return dict(sorted(counts.items()))

    def __len__(self) -> int:
        return len(self._ops)

    def __repr__(self) -> str:
        return (
            f"QuantumCircuit(num_qubits={self.num_qubits}, "
            f"operaciones={len(self._ops)})"
        )
