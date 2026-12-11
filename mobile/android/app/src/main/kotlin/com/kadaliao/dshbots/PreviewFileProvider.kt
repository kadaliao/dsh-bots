package com.kadaliao.dshbots

import androidx.core.content.FileProvider

/** Hands a downloaded file to the app that opens its type (`dshbots/files` in MainActivity); a class of its own so it
 *  never clashes with the providers of plugins. Paths: res/xml/preview_paths.xml. */
class PreviewFileProvider : FileProvider()
