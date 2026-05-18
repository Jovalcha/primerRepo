"""Matrices de puertas cuánticas estándar.

Todas las matrices son arrays de numpy con dtype complejo. Las puertas
parametrizadas (rotaciones, fase arbitraria) se exponen como funciones.
"""

from __future__ import annotations

import numpy as np

_SQRT2_INV = 1.0 / np.sqrt(2.0)

# Puertas de un qubit (constantes)
I = np.array([[1, 0], [0, 1]], dtype=complex)
X = np.array([[0, 1], [1, 0]], dtype=complex)
Y = np.array([[0, -1j], [1j, 0]], dtype=complex)
Z = np.array([[1, 0], [0, -1]], dtype=complex)
H = _SQRT2_INV * np.array([[1, 1], [1, -1]], dtype=complex)
S = np.array([[1, 0], [0, 1j]], dtype=complex)
SDG = np.array([[1, 0], [0, -1j]], dtype=complex)
T = np.array([[1, 0], [0, np.exp(1j * np.pi / 4)]], dtype=complex)
TDG = np.array([[1, 0], [0, np.exp(-1j * np.pi / 4)]], dtype=complex)


def rx(theta: float) -> np.ndarray:
    """Rotación alrededor del eje X."""
    c, s = np.cos(theta / 2), np.sin(theta / 2)
    return np.array([[c, -1j * s], [-1j * s, c]], dtype=complex)


def ry(theta: float) -> np.ndarray:
    """Rotación alrededor del eje Y."""
    c, s = np.cos(theta / 2), np.sin(theta / 2)
    return np.array([[c, -s], [s, c]], dtype=complex)


def rz(theta: float) -> np.ndarray:
    """Rotación alrededor del eje Z."""
    return np.array(
        [[np.exp(-1j * theta / 2), 0], [0, np.exp(1j * theta / 2)]], dtype=complex
    )


def phase(lam: float) -> np.ndarray:
    """Puerta de fase: |1> -> e^{i·lam}|1>."""
    return np.array([[1, 0], [0, np.exp(1j * lam)]], dtype=complex)


def u(theta: float, phi: float, lam: float) -> np.ndarray:
    """Puerta universal de un qubit (convención U3 de OpenQASM)."""
    c, s = np.cos(theta / 2), np.sin(theta / 2)
    return np.array(
        [
            [c, -np.exp(1j * lam) * s],
            [np.exp(1j * phi) * s, np.exp(1j * (phi + lam)) * c],
        ],
        dtype=complex,
    )


# Mapa nombre -> matriz para puertas de un qubit sin parámetros.
SINGLE_QUBIT_GATES = {
    "I": I,
    "X": X,
    "Y": Y,
    "Z": Z,
    "H": H,
    "S": S,
    "SDG": SDG,
    "T": T,
    "TDG": TDG,
}
