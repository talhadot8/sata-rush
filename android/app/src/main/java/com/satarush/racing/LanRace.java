package com.satarush.racing;

import java.io.IOException;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.java_websocket.WebSocket;
import org.java_websocket.drafts.Draft_6455;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.protocols.Protocol;
import org.java_websocket.server.WebSocketServer;
import org.json.*;

// The same protocol as the desktop host. Only the host controls the starting grid.
final class LanRace extends WebSocketServer {
    private static final int DISCOVERY = 47801;
    private static final String QUERY = "talhas-game?";
    private final CountDownLatch bound = new CountDownLatch(1);
    private final String token = UUID.randomUUID().toString(), name;
    private final int capacity;
    private final Map<WebSocket, String> seats = new LinkedHashMap<>(), last = new HashMap<>();
    private WebSocket host;
    private boolean locked;
    private int n;
    private volatile DatagramSocket responder;

    LanRace(String label, int limit) {
        super(new InetSocketAddress(0), 2, Collections.singletonList(
            new Draft_6455(Collections.emptyList(), Collections.singletonList(new Protocol("")), 8192)));
        capacity = Math.max(1, Math.min(6, limit));
        name = label == null ? "Player" : label.substring(0, Math.min(14, label.length()));
        setTcpNoDelay(true);
    }

    private static List<InterfaceAddress> links() {
        List<InterfaceAddress> out = new ArrayList<>();
        try {
            for (NetworkInterface nic : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nic.isUp() || nic.isLoopback()) continue;
                for (InterfaceAddress a : nic.getInterfaceAddresses())
                    if (a.getAddress() instanceof Inet4Address && a.getAddress().isSiteLocalAddress())
                        out.add(a);
            }
        } catch (Exception ignored) { /* Some devices restrict interface enumeration. */ }
        return out;
    }

    JSONObject openLobby() throws Exception {
        start();
        if (!bound.await(3, TimeUnit.SECONDS) || getPort() < 1) throw new IOException("LAN unavailable");
        JSONArray addresses = new JSONArray();
        for (InterfaceAddress a : links()) addresses.put(a.getAddress().getHostAddress());
        try {
            DatagramSocket d = new DatagramSocket(null);
            d.setReuseAddress(true);
            d.bind(new InetSocketAddress(DISCOVERY));
            responder = d;
            new Thread(() -> answer(d), "RaceDiscovery").start();
        } catch (IOException ignored) { /* Direct address entry also works without discovery. */ }
        return new JSONObject().put("token", token).put("port", getPort()).put("addresses", addresses);
    }

    void closeLobby() {
        if (responder != null) responder.close();
        try { stop(450); } catch (InterruptedException interrupted) { Thread.currentThread().interrupt(); }
    }

    private synchronized boolean accepting() {
        return host != null && !locked && seats.size() < capacity;
    }

    private void answer(DatagramSocket socket) {
        try {
            byte[] info = new JSONObject().put("game", "talhas-game").put("port", getPort())
                .put("name", name).toString().getBytes(StandardCharsets.UTF_8);
            while (!socket.isClosed()) {
                DatagramPacket p = new DatagramPacket(new byte[64], 64);
                socket.receive(p);
                if (accepting() && p.getAddress().isSiteLocalAddress() &&
                    QUERY.equals(new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8))) {
                    socket.send(new DatagramPacket(info, info.length, p.getSocketAddress()));
                }
            }
        } catch (IOException | JSONException ignored) { /* Closing the socket stops discovery. */ }
        finally { socket.close(); }
    }

    static JSONArray find() {
        JSONArray found = new JSONArray();
        Set<String> seen = new HashSet<>();
        try (DatagramSocket d = new DatagramSocket()) {
            d.setBroadcast(true);
            d.setSoTimeout(150);
            Set<InetAddress> targets = new HashSet<>();
            targets.add(InetAddress.getByName("255.255.255.255"));
            for (InterfaceAddress a : links()) if (a.getBroadcast() != null) targets.add(a.getBroadcast());
            byte[] query = QUERY.getBytes(StandardCharsets.UTF_8);
            for (InetAddress to : targets) {
                try { d.send(new DatagramPacket(query, query.length, to, DISCOVERY)); }
                catch (IOException ignored) { /* Try the next interface. */ }
            }
            long end = System.nanoTime() + 700000000L;
            while (System.nanoTime() < end && !Thread.interrupted()) {
                DatagramPacket p = new DatagramPacket(new byte[1024], 1024);
                try {
                    d.receive(p);
                    String address = p.getAddress().getHostAddress();
                    if (!p.getAddress().isSiteLocalAddress()) continue;
                    JSONObject item = new JSONObject(new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8));
                    int port = item.optInt("port");
                    if ("talhas-game".equals(item.optString("game")) && port > 0 && port <= 65535 && seen.add(address))
                        found.put(new JSONObject().put("name", item.optString("name")).put("port", port).put("address", address));
                } catch (SocketTimeoutException | JSONException ignored) { /* Continue until the deadline. */ }
            }
        } catch (IOException ignored) { /* Return any rooms already discovered. */ }
        return found;
    }

    @Override public void onStart() { bound.countDown(); }
    @Override public void onError(WebSocket client, Exception error) {
        if (client == null) bound.countDown();
    }

    private void others(WebSocket sender, String text) {
        for (WebSocket peer : seats.keySet()) if (peer != sender && peer.isOpen()) peer.send(text);
    }

    @Override public synchronized void onOpen(WebSocket client, ClientHandshake request) {
        String path = request.getResourceDescriptor();
        InetAddress addr = client.getRemoteSocketAddress().getAddress();
        boolean owner = host == null && addr.isLoopbackAddress() && path.equals("/race?host=" + token);
        if (!owner && (!path.equals("/race") || !(addr.isSiteLocalAddress() || addr.isLoopbackAddress()))) {
            client.close(1008);
            return;
        }
        if (!owner && !accepting()) {
            client.send("{\"full\":true,\"locked\":" + locked + "}");
            client.close();
            return;
        }
        if (owner) host = client;
        String id = "p" + (++n);
        seats.put(client, id);
        client.send("{\"welcome\":\"" + id + "\",\"capacity\":" + capacity + ",\"now\":" + System.currentTimeMillis() + "}");
        for (String snapshot : last.values()) client.send(snapshot);
    }

    @Override public synchronized void onMessage(WebSocket client, String text) {
        if (!seats.containsKey(client) || text.length() > 8192) return;
        try {
            JSONObject msg = new JSONObject(text);
            if (msg.opt("ping") instanceof Number) {
                client.send(new JSONObject().put("pong", msg.getLong("ping"))
                    .put("now", System.currentTimeMillis()).toString());
                return;
            }
            JSONObject p = msg.optJSONObject("p");
            if (p == null || p.optInt("v") != 1) return;
            String id = seats.get(client);
            p.put("uid", id).put("host", host == client);
            if (host == client) {
                JSONObject race = p.optJSONObject("race");
                if (race != null && !locked) {
                    JSONArray ids = race.optJSONArray("ids");
                    Set<String> roster = new HashSet<>();
                    if (ids != null) for (int i = 0; i < ids.length(); i++) roster.add(ids.optString(i));
                    if (ids == null || ids.length() != seats.size() || !roster.containsAll(seats.values())) {
                        client.send("{\"changed\":true}");
                        return;
                    }
                }
                locked = race != null;
            } else {
                for (String key : new String[]{"race", "go", "setup", "startAt", "q"}) p.remove(key);
            }
            String snapshot = new JSONObject().put("id", id).put("p", p).toString();
            last.put(client, snapshot);
            others(client, snapshot);
        } catch (JSONException ignored) { /* Drop malformed updates. */ }
    }

    @Override public void onClose(WebSocket client, int code, String reason, boolean remote) {
        List<WebSocket> peers;
        boolean ending;
        String id;
        synchronized (this) {
            id = seats.remove(client);
            last.remove(client);
            if (id == null) return;
            peers = new ArrayList<>(seats.keySet());
            ending = client == host;
            if (ending) host = null;
        }
        // A peer can be closing on another worker. Release the lobby lock before
        // taking a socket lock or asking another connection to shut down.
        for (WebSocket peer : peers) {
            if (peer.isOpen()) {
                try { peer.send("{\"gone\":\"" + id + "\"}"); }
                catch (org.java_websocket.exceptions.WebsocketNotConnectedException ignored) {
                    // The peer disconnected after the snapshot.
                }
            }
            if (ending) peer.close();
        }
    }
}
