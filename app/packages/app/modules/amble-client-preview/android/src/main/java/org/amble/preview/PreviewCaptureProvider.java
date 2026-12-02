package org.amble.preview;

import androidx.core.content.FileProvider;

/**
 * Gives the system camera one write target inside the preview capture cache. A subclass keeps
 * this authority separate from other modules' FileProvider declarations.
 */
public final class PreviewCaptureProvider extends FileProvider {}
