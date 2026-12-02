# dmgbuild settings for Folevi's disk image. make-dmg.sh passes app, art (render.swift's output folder) and icon.
# The window size and icon centres (Finder's top-left coordinates) must match render.swift.
import os.path

app = defines["app"]  # noqa: F821 (dmgbuild provides `defines`)
art = defines["art"]  # noqa: F821
app_name = os.path.basename(app)

format = "UDZO"
filesystem = "HFS+"
files = [app]
symlinks = {"Applications": "/Applications"}
icon = defines["icon"]  # noqa: F821

background = os.path.join(art, "background.tiff")
window_rect = ((200, 120), (640, 480))
default_view = "icon-view"
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
show_icon_preview = False
include_icon_view_settings = True
arrange_by = None
icon_size = 128
text_size = 13
label_pos = "bottom"
icon_locations = {app_name: (180, 196), "Applications": (460, 196)}
# No hide_extensions: dmgbuild hides an extension by writing com.apple.FinderInfo onto the bundle, which breaks
# the app's signature (codesign --verify --deep --strict: "resource fork, Finder information, or similar detritus
# not allowed"). Finder hides ".app" by default anyway.
