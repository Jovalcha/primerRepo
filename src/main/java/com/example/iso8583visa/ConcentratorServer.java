package com.example.iso8583visa;

import org.jpos.iso.BaseChannel;
import org.jpos.iso.ISOException;
import org.jpos.iso.ISOMsg;
import org.jpos.iso.ISORequestListener;
import org.jpos.iso.ISOServer;
import org.jpos.iso.ISOSource;
import org.jpos.iso.ServerChannel;
import org.jpos.iso.channel.ASCIIChannel;
import org.jpos.iso.channel.NACChannel;
import org.jpos.iso.packager.ISO87APackager;
import org.jpos.util.NameRegistrar;
import org.jpos.util.ThreadPool;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Servidor TCP/IP que acepta conexiones del concentrador, lee los mensajes
 * ISO 8583 entrantes, los convierte a VISA BASE I y (opcionalmente) los
 * reenvia al host VISA, devolviendo la respuesta al concentrador.
 */
public final class ConcentratorServer implements ISORequestListener {

    private static final Logger log = LoggerFactory.getLogger(ConcentratorServer.class);

    private final int port;
    private final String channelType;
    private final VisaForwarder forwarder;
    private final Iso8583ToVisaConverter converter = new Iso8583ToVisaConverter();

    private ISOServer server;

    public ConcentratorServer(int port, String channelType, VisaForwarder forwarder) {
        this.port = port;
        this.channelType = channelType;
        this.forwarder = forwarder;
    }

    public void start() throws ISOException {
        ISO87APackager packager = new ISO87APackager();
        ServerChannel channel = buildChannel(packager);

        server = new ISOServer(port, channel, new ThreadPool(1, 50));
        server.addISORequestListener(this);
        new Thread(server, "concentrator-iso-server").start();
        NameRegistrar.register("server.concentrator", server);
    }

    public void stop() {
        if (server != null) {
            server.shutdown();
            log.info("Servidor del concentrador detenido");
        }
        if (forwarder != null) {
            forwarder.stop();
        }
    }

    private ServerChannel buildChannel(ISO87APackager packager) {
        BaseChannel ch = "NAC".equalsIgnoreCase(channelType)
                ? new NACChannel()
                : new ASCIIChannel();
        ch.setPackager(packager);
        return (ServerChannel) ch;
    }

    @Override
    public boolean process(ISOSource source, ISOMsg request) {
        try {
            log.info("<- Concentrador MTI={} DE11={} DE37={}",
                    request.getMTI(),
                    request.getString(11),
                    request.getString(37));

            ISOMsg visaMsg = converter.toVisa(request);
            log.info("-> Convertido a VISA BASE I MTI={} DE3={} DE7={}",
                    visaMsg.getMTI(),
                    visaMsg.getString(3),
                    visaMsg.getString(7));

            ISOMsg visaResponse = (forwarder != null)
                    ? forwarder.send(visaMsg)
                    : echoApproved(visaMsg);

            ISOMsg concentratorResponse = converter.toConcentratorResponse(request, visaResponse);
            source.send(concentratorResponse);
            log.info("-> Concentrador respuesta MTI={} DE39={}",
                    concentratorResponse.getMTI(),
                    concentratorResponse.getString(39));
            return true;
        } catch (Exception e) {
            log.error("Error procesando mensaje del concentrador", e);
            try {
                source.send(converter.buildErrorResponse(request, "96"));
            } catch (Exception ignored) {
                // conexion ya cerrada
            }
            return false;
        }
    }

    /** Respuesta simulada cuando no hay host VISA configurado. */
    private ISOMsg echoApproved(ISOMsg visaMsg) throws ISOException {
        ISOMsg resp = (ISOMsg) visaMsg.clone();
        resp.setResponseMTI();
        resp.set(39, "00");
        return resp;
    }
}
