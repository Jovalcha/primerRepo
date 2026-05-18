package com.example.iso8583visa;

import org.jpos.iso.ISOException;
import org.jpos.iso.ISOMsg;
import org.jpos.iso.ISOUtil;
import org.jpos.iso.channel.NACChannel;
import org.jpos.iso.packager.Base1Packager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Cliente TCP/IP hacia el host VISA. Usa NACChannel (prefijo de longitud de
 * 2 bytes), que es el framing tipico de VISA BASE I, con el packager VISA.
 *
 * El envio es sincrono y serializado: adecuado para un componente conversor.
 * Para alto volumen conviene migrar a un jPOS QMUX con casacion por DE11/DE37.
 */
public final class VisaForwarder {

    private static final Logger log = LoggerFactory.getLogger(VisaForwarder.class);

    private final NACChannel channel;
    private final Object lock = new Object();

    /** TPDU de 5 bytes que exige el framing NAC de VISA (configurable). */
    private static final byte[] TPDU = ISOUtil.hex2byte(
            System.getProperty("visa.tpdu", "0000000000"));

    public VisaForwarder(String host, int port, int timeoutMs)
            throws ISOException, java.net.SocketException {
        this.channel = new NACChannel(host, port, new Base1Packager(), TPDU);
        this.channel.setTimeout(timeoutMs);
    }

    public void start() {
        // La conexion se establece de forma perezosa en el primer send().
        log.info("VisaForwarder inicializado");
    }

    public ISOMsg send(ISOMsg visaRequest) throws ISOException {
        synchronized (lock) {
            try {
                if (!channel.isConnected()) {
                    channel.connect();
                    log.info("Conectado al host VISA");
                }
                channel.send(visaRequest);
                ISOMsg response = channel.receive();
                log.info("<- VISA respuesta MTI={} DE39={}",
                        response.getMTI(), response.getString(39));
                return response;
            } catch (Exception e) {
                disconnectQuietly();
                throw new ISOException("Fallo el reenvio al host VISA", e);
            }
        }
    }

    public void stop() {
        disconnectQuietly();
    }

    private void disconnectQuietly() {
        try {
            if (channel.isConnected()) {
                channel.disconnect();
            }
        } catch (Exception ignored) {
            // best effort
        }
    }
}
