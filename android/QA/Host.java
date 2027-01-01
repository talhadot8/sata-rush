package com.satarush.racing;

class Host {
    public static void main(String[] args) throws Exception {
        LanRace race = new LanRace("Android", Integer.parseInt(args[0]));
        try {
            System.out.println(race.openLobby());
            System.in.read();
        } finally { race.closeLobby(); }
    }
}
