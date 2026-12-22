# Source this file from the host scripts after setting PI_ROAM_ROOT to the
# project directory. It keeps Pi Roam's generated files inside ./data/host.

: "${PI_ROAM_ROOT:?set PI_ROAM_ROOT to the project directory before sourcing data-env.sh}"

PI_ROAM_DATA_DIR=$PI_ROAM_ROOT/data
PI_ROAM_HOST_HOME=$PI_ROAM_DATA_DIR/host/home
PI_ROAM_HOST_TMP=$PI_ROAM_DATA_DIR/host/tmp
PI_ROAM_HOST_RUN=$PI_ROAM_DATA_DIR/host/run

export PI_ROAM_ROOT PI_ROAM_DATA_DIR PI_ROAM_HOST_HOME PI_ROAM_HOST_TMP PI_ROAM_HOST_RUN
export HOME=$PI_ROAM_HOST_HOME
export TMPDIR=$PI_ROAM_HOST_TMP
export XDG_RUNTIME_DIR=$PI_ROAM_HOST_RUN
export XDG_CONFIG_HOME=$HOME/.config
export XDG_DATA_HOME=$HOME/.local/share
export XDG_STATE_HOME=$HOME/.local/state
export XDG_CACHE_HOME=$HOME/.cache
