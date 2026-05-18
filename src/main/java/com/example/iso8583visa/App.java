package com.example.iso8583visa;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Punto de entrada. Levanta el servidor TCP que recibe los mensajes ISO 8583
 * del concentrador y los convierte al formato VISA BASE I.
 *
 * Configuracion por variables de entorno o -D (con valores por defecto):
 *
 *   concentrator.port   Puerto donde escucha al concentrador        (default 7000)
 *   concentrator.channel Canal jPOS del lado concentrador            (default ASCII)
 *   visa.host           Host VISA destino (vacio = solo convertir)   (default vacio)
 *   visa.port           Puerto VISA destino                          (default 0)
 *   visa.timeout.ms     Timeout de respuesta del host VISA           (default 30000)
 */
public final class App {

    private static final Logger log = LoggerFactory.getLogger(App.class);

    private App() {
    }

    public static void main(String[] args) throws Exception {
        int concentratorPort = intCfg("concentrator.port", 7000);
        String concentratorChannel = cfg("concentrator.channel", "ASCII");
        String visaHost = cfg("visa.host", "");
        int visaPort = intCfg("visa.port", 0);
        int visaTimeout = intCfg("visa.timeout.ms", 30_000);

        VisaForwarder forwarder = null;
        if (!visaHost.isBlank() && visaPort > 0) {
            forwarder = new VisaForwarder(visaHost, visaPort, visaTimeout);
            forwarder.start();
            log.info("Reenvio a host VISA habilitado: {}:{}", visaHost, visaPort);
        } else {
            log.warn("Sin host VISA configurado: el componente solo convierte y "
                    + "responde un eco (DE39=00). Defina visa.host/visa.port para reenviar.");
        }

        ConcentratorServer server =
                new ConcentratorServer(concentratorPort, concentratorChannel, forwarder);
        server.start();

        log.info("Conversor ISO 8583 -> VISA BASE I escuchando en el puerto {} (canal {})",
                concentratorPort, concentratorChannel);

        Runtime.getRuntime().addShutdownHook(new Thread(server::stop));
        Thread.currentThread().join();
    }

    private static String cfg(String key, String def) {
        String v = System.getProperty(key);
        if (v == null || v.isBlank()) {
            v = System.getenv(key.replace('.', '_').toUpperCase());
        }
        return (v == null || v.isBlank()) ? def : v;
    }

    private static int intCfg(String key, int def) {
        try {
            return Integer.parseInt(cfg(key, Integer.toString(def)));
        } catch (NumberFormatException e) {
            return def;
        }
    }
}
