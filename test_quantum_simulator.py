"""Pruebas del simulador cuántico (ejecutar con: python -m pytest -q)."""

import numpy as np
import pytest

from quantum_simulator import QuantumCircuit, gates


def test_initial_state():
    qc = QuantumCircuit(3)
    sv = qc.statevector()
    assert sv.shape == (8,)
    assert np.isclose(sv[0], 1.0)
    assert np.allclose(sv[1:], 0.0)


def test_x_flips_qubit():
    qc = QuantumCircuit(1)
    qc.x(0)
    assert np.allclose(qc.statevector(), [0, 1])


def test_hadamard_superposition():
    qc = QuantumCircuit(1)
    qc.h(0)
    assert np.allclose(qc.statevector(), [1 / np.sqrt(2)] * 2)


def test_bell_state():
    qc = QuantumCircuit(2)
    qc.h(0)
    qc.cx(0, 1)
    sv = qc.statevector()
    expected = np.array([1, 0, 0, 1]) / np.sqrt(2)
    assert np.allclose(sv, expected)


def test_cx_only_when_control_set():
    qc = QuantumCircuit(2)
    qc.cx(0, 1)  # control en 0 -> sin cambios
    assert np.allclose(qc.statevector(), [1, 0, 0, 0])

    qc2 = QuantumCircuit(2)
    qc2.x(0)
    qc2.cx(0, 1)  # control en 1 -> target se invierte
    assert np.allclose(qc2.statevector(), [0, 0, 0, 1])


def test_toffoli():
    qc = QuantumCircuit(3)
    qc.x(0)
    qc.x(1)
    qc.ccx(0, 1, 2)
    assert np.allclose(qc.statevector(), [0, 0, 0, 0, 0, 0, 0, 1])


def test_swap():
    qc = QuantumCircuit(2)
    qc.x(0)
    qc.swap(0, 1)
    assert np.allclose(qc.statevector(), [0, 1, 0, 0])


def test_probabilities_sum_to_one():
    qc = QuantumCircuit(3)
    qc.h(0)
    qc.ry(0.7, 1)
    qc.cx(0, 2)
    assert np.isclose(qc.probabilities().sum(), 1.0)


def test_measurement_distribution():
    qc = QuantumCircuit(1)
    qc.h(0)
    counts = qc.measure_all(shots=4000, seed=123)
    assert set(counts) == {"0", "1"}
    # ~50/50 con margen amplio
    assert abs(counts["0"] - counts["1"]) < 400


def test_rotations_are_unitary():
    for g in (gates.rx(1.1), gates.ry(-0.4), gates.rz(2.0), gates.u(0.3, 0.5, 0.9)):
        assert np.allclose(g @ g.conj().T, np.eye(2))


def test_invalid_qubit_raises():
    qc = QuantumCircuit(2)
    with pytest.raises(ValueError):
        qc.x(5)
    with pytest.raises(ValueError):
        qc.cx(0, 0)


def test_arbitrary_unitary():
    qc = QuantumCircuit(1)
    qc.unitary(gates.X, [0])
    assert np.allclose(qc.statevector(), [0, 1])
