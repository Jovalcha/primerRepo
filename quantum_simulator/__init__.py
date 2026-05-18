"""Simulador de computadora cuántica por vector de estado.

Uso rápido::

    from quantum_simulator import QuantumCircuit

    qc = QuantumCircuit(2)
    qc.h(0)
    qc.cx(0, 1)            # estado de Bell
    print(qc.measure_all(shots=1000, seed=42))
"""

from .circuit import QuantumCircuit
from . import gates

__all__ = ["QuantumCircuit", "gates"]
__version__ = "0.1.0"
