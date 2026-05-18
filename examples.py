"""Ejemplos ejecutables del simulador cuántico.

Ejecuta::

    python examples.py
"""

from __future__ import annotations

import numpy as np

from quantum_simulator import QuantumCircuit


def bell_state() -> None:
    """Estado de Bell (|00> + |11>)/sqrt(2): qubits máximamente entrelazados."""
    qc = QuantumCircuit(2)
    qc.h(0)
    qc.cx(0, 1)
    print("Estado de Bell")
    print("  vector :", np.round(qc.statevector(), 3))
    print("  conteos:", qc.measure_all(shots=1000, seed=1))


def ghz_state(n: int = 3) -> None:
    """Estado GHZ de n qubits: (|00..0> + |11..1>)/sqrt(2)."""
    qc = QuantumCircuit(n)
    qc.h(0)
    for q in range(n - 1):
        qc.cx(q, q + 1)
    print(f"Estado GHZ ({n} qubits)")
    print("  conteos:", qc.measure_all(shots=1000, seed=2))


def deutsch_jozsa_constant() -> None:
    """Deutsch-Jozsa con oráculo constante f(x)=0.

    Resultado esperado: el registro de entrada colapsa siempre a 0...0.
    """
    n = 3  # 2 qubits de entrada + 1 auxiliar
    qc = QuantumCircuit(n)
    qc.x(2)
    for q in range(n):
        qc.h(q)
    # Oráculo constante: no hace nada.
    for q in range(2):
        qc.h(q)
    counts = qc.measure_all(shots=500, seed=3)
    # Solo nos interesan los 2 primeros qubits (entrada).
    inputs = {}
    for bits, c in counts.items():
        inputs[bits[:2]] = inputs.get(bits[:2], 0) + c
    print("Deutsch-Jozsa (oráculo constante)")
    print("  registro de entrada:", inputs, "-> función constante si todo es '00'")


def grover_two_qubits() -> None:
    """Búsqueda de Grover en 2 qubits, marcando el estado |11>."""
    qc = QuantumCircuit(2)
    qc.h(0)
    qc.h(1)
    # Oráculo: fase -1 sobre |11>  (= CZ)
    qc.cz(0, 1)
    # Difusor.
    qc.h(0)
    qc.h(1)
    qc.x(0)
    qc.x(1)
    qc.cz(0, 1)
    qc.x(0)
    qc.x(1)
    qc.h(0)
    qc.h(1)
    print("Grover (2 qubits, objetivo |11>)")
    print("  conteos:", qc.measure_all(shots=1000, seed=4))


def main() -> None:
    bell_state()
    print()
    ghz_state(3)
    print()
    deutsch_jozsa_constant()
    print()
    grover_two_qubits()


if __name__ == "__main__":
    main()
