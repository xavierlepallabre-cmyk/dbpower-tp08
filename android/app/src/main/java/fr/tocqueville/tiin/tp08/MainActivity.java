package fr.tocqueville.tiin.tp08;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.WindowManager;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * DBPower TP08 — application Android.
 * Affiche l'application web embarquée (assets/www) et lit le banc en http (lecture seule).
 * Conception originale : Xavier Le Pallabre — CC BY-NC-SA 4.0.
 */
public class MainActivity extends Activity {

    private static final String DOSSIER = "DBPower TP08";
    private WebView web;

    @Override
    protected void onCreate(Bundle etat) {
        super.onCreate(etat);
        // L'écran reste allumé pendant les essais.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView vue, WebResourceRequest requete) {
                Uri uri = requete.getUrl();
                if ("file".equals(uri.getScheme())) return false;
                // Liens externes (licence…) : navigateur du système.
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignore) {
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Pont(), "DBPowerAndroid");

        if (etat != null) web.restoreState(etat);
        else web.loadUrl("file:///android_asset/www/index.html");
    }

    @Override
    protected void onSaveInstanceState(Bundle etat) {
        super.onSaveInstanceState(etat);
        web.saveState(etat);
    }

    private void message(final String texte) {
        runOnUiThread(() -> Toast.makeText(MainActivity.this, texte, Toast.LENGTH_LONG).show());
    }

    /** Fonctions appelées depuis la page : window.DBPowerAndroid. */
    private class Pont {

        @JavascriptInterface
        public void enregistrer(String nom, String contenu, String type) {
            byte[] octets = contenu.getBytes(StandardCharsets.UTF_8);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, nom);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + DOSSIER);
                    ContentResolver cr = getContentResolver();
                    Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) throw new Exception("emplacement indisponible");
                    try (OutputStream out = cr.openOutputStream(uri)) {
                        if (out == null) throw new Exception("écriture impossible");
                        out.write(octets);
                    }
                    message("Enregistré dans Téléchargements/" + DOSSIER + " : " + nom);
                } else {
                    File dossier = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), DOSSIER);
                    if (!dossier.exists() && !dossier.mkdirs()) throw new Exception("dossier impossible à créer");
                    File fichier = new File(dossier, nom);
                    try (FileOutputStream out = new FileOutputStream(fichier)) {
                        out.write(octets);
                    }
                    message("Enregistré : " + fichier.getAbsolutePath());
                }
            } catch (Exception e) {
                message("Enregistrement impossible : " + e.getMessage());
            }
        }

        @JavascriptInterface
        public void imprimer(final String titre) {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
                if (pm == null) {
                    message("Impression indisponible sur cette tablette.");
                    return;
                }
                pm.print(titre, web.createPrintDocumentAdapter(titre), new PrintAttributes.Builder().build());
            });
        }
    }
}
