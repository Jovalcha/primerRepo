package com.example.iso8583visa;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.TimeZone;

import org.jpos.iso.ISOException;
import org.jpos.iso.ISOMsg;
import org.jpos.iso.ISOPackager;
import org.jpos.iso.ISOUtil;
import org.jpos.iso.packager.Base1Packager;

/**
 * Convierte un ISOMsg ISO 8583:1987 generico (proveniente del concentrador)
 * a un ISOMsg con el packager VISA BASE I, y construye la respuesta de vuelta.
 *
 * El mapeo cubre los data elements comunes. Los campos privados de red
 * (DE48/DE60..DE63) son especificos del adquirente/emisor VISA: estan
 * marcados como puntos de extension porque su contenido depende del
 * contrato VISA de cada institucion (no es informacion publica).
 */
public final class Iso8583ToVisaConverter {

    /** Packager Visa BASE I nativo de jPOS. */
    private final ISOPackager visaPackager = new Base1Packager();

    /** Data elements que se copian tal cual si existen en el origen. */
    private static final int[] PASSTHROUGH = {
            2, 3, 4, 11, 12, 13, 14, 18, 19, 22, 23, 25, 28, 32, 33, 35, 37,
            38, 41, 42, 43, 44, 49, 52, 54, 55, 90, 95, 100, 102, 103
    };

    /** Convierte el request del concentrador a VISA BASE I. */
    public ISOMsg toVisa(ISOMsg src) throws ISOException {
        ISOMsg visa = new ISOMsg();
        visa.setPackager(visaPackager);

        visa.setMTI(normalizeMti(src.getMTI()));

        for (int de : PASSTHROUGH) {
            if (src.hasField(de)) {
                if (isBinary(src, de)) {
                    visa.set(de, src.getBytes(de));
                } else {
                    visa.set(de, src.getString(de));
                }
            }
        }

        // DE7: fecha/hora de transmision (MMDDhhmmss UTC). VISA la exige.
        if (!visa.hasField(7)) {
            visa.set(7, transmissionDateTime());
        }

        // DE3: processing code. VISA usa el formato estandar de 6 digitos
        // (tt ss ss). Si el origen lo envia con menos digitos se normaliza.
        if (src.hasField(3)) {
            visa.set(3, ISOUtil.zeropad(src.getString(3), 6));
        }

        // DE22: POS entry mode. ISO:1987 usa 3 (o 4) digitos; Visa BASE I
        // espera 3 digitos: 2 de modo de captura + 1 de capacidad de PIN.
        if (src.hasField(22)) {
            String e22 = src.getString(22);
            visa.set(22, e22.length() >= 3 ? e22.substring(0, 3) : ISOUtil.zeropad(e22, 3));
        }

        // DE32: institucion adquirente. Si no viene, debe inyectarse el BIN
        // adquirente asignado por VISA (especifico de la institucion).
        // visa.set(32, ACQUIRER_BIN);

        // Punto de extension: campos privados VISA (DE48/DE60..DE63),
        // dependientes del contrato VISA de cada institucion.
        // mapPrivateFields(src, visa);

        return visa;
    }

    /**
     * Construye la respuesta hacia el concentrador a partir de la respuesta
     * VISA, reusando el packager del request original.
     */
    public ISOMsg toConcentratorResponse(ISOMsg originalRequest, ISOMsg visaResponse)
            throws ISOException {
        ISOMsg resp = new ISOMsg();
        resp.setPackager(originalRequest.getPackager());
        resp.setMTI(responseMti(originalRequest.getMTI()));

        copyIfPresent(originalRequest, resp, 2, 3, 4, 11, 12, 13, 14, 32, 37, 41, 42);
        resp.set(39, visaResponse.hasField(39) ? visaResponse.getString(39) : "00");
        copyIfPresent(visaResponse, resp, 38, 44, 54, 55);
        return resp;
    }

    /** Respuesta de error hacia el concentrador con el DE39 indicado. */
    public ISOMsg buildErrorResponse(ISOMsg originalRequest, String responseCode) {
        try {
            ISOMsg resp = new ISOMsg();
            resp.setPackager(originalRequest.getPackager());
            resp.setMTI(responseMti(originalRequest.getMTI()));
            copyIfPresent(originalRequest, resp, 11, 37, 41);
            resp.set(39, responseCode);
            return resp;
        } catch (ISOException e) {
            throw new IllegalStateException("No se pudo construir respuesta de error", e);
        }
    }

    private static void copyIfPresent(ISOMsg from, ISOMsg to, int... des) throws ISOException {
        for (int de : des) {
            if (from.hasField(de)) {
                to.set(de, from.getString(de));
            }
        }
    }

    private static String normalizeMti(String mti) {
        // ISO:1987 y Visa BASE I comparten la familia 0x00; se conserva el MTI.
        return mti;
    }

    private static String responseMti(String requestMti) throws ISOException {
        int n = Integer.parseInt(requestMti);
        return ISOUtil.zeropad(Integer.toString(n + 10), 4);
    }

    private static boolean isBinary(ISOMsg msg, int de) {
        try {
            return msg.getComponent(de) != null
                    && msg.getComponent(de).getValue() instanceof byte[];
        } catch (Exception e) {
            return false;
        }
    }

    private static String transmissionDateTime() {
        SimpleDateFormat fmt = new SimpleDateFormat("MMddHHmmss");
        fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
        return fmt.format(new Date());
    }
}
