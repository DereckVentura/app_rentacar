"""Genera los diagramas del caso AutoRent con Matplotlib."""
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

OUT = Path(__file__).resolve().parents[1] / "docs" / "poe" / "figuras"
NAVY = "#193B63"
PALE = "#EAF1F8"
INK = "#17314F"

def canvas(width, height=4):
    fig, ax = plt.subplots(figsize=(width, height))
    fig.subplots_adjust(0, 0, 1, 1)
    ax.set(xlim=(0, 100), ylim=(0, 100))
    ax.axis("off")
    return fig, ax

def box(ax, x, y, w, h, label, dark=False, size=10):
    ax.add_patch(FancyBboxPatch((x-w/2, y-h/2), w, h, boxstyle="round,pad=0.35,rounding_size=2",
                                facecolor=NAVY if dark else PALE, edgecolor=NAVY, linewidth=1.1))
    ax.text(x, y, label, ha="center", va="center",
            color="white" if dark else INK, fontsize=size, weight="normal")

def arrow(ax, x1, y1, x2, y2):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", color=NAVY,
                                 mutation_scale=11, linewidth=1.1, shrinkA=2, shrinkB=2))

def save(fig, name):
    fig.savefig(OUT / f"{name}.png", dpi=230, facecolor="white")
    plt.close(fig)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    fig, ax = canvas(8, 3.25)
    box(ax, 16, 73, 26, 19, "React / Vinext\nCliente web")
    box(ax, 16, 29, 26, 19, "Flutter\nCliente Android")
    box(ax, 48, 51, 25, 26, "Worker\nAPI HTTPS y reloj", True)
    box(ax, 83, 78, 28, 16, "D1\nEstados y avisos")
    box(ax, 83, 51, 28, 16, "R2\nImágenes privadas")
    box(ax, 83, 24, 28, 16, "Web Push y FCM\nEntrega de avisos")
    for start, stop in [((29,73),(35.5,57)),((29,29),(35.5,45)),
                        ((60.5,57),(69,78)),((60.5,51),(69,51)),((60.5,45),(69,24))]:
        arrow(ax,*start,*stop)
    save(fig, "arquitectura")

    fig, ax = canvas(7.5, 2.6)
    box(ax, 16, 52, 29, 25, "Administración\nconfirma reserva", True, 12)
    box(ax, 48, 52, 23, 25, "Cambio en D1", False, 12)
    box(ax, 81, 76, 33, 22, "Historial de estado", False, 12)
    box(ax, 81, 28, 33, 22, "Aviso al cliente", False, 12)
    arrow(ax,30.5,52,36.5,52)
    arrow(ax,59.5,57,64.5,76)
    arrow(ax,59.5,47,64.5,28)
    save(fig, "eventos")

    fig, ax = canvas(8.0, 4.0)
    xs = (11, 35, 63, 88)
    for x, label in zip(xs, ("Cliente", "API / Worker", "D1", "Administración")):
        box(ax, x, 88, 21, 13, label, True, 9)
        ax.plot([x,x],[14,81],color="#8C9BB0",linestyle="--",linewidth=0.8)
    for i, (start,end,label) in enumerate([
        (0,1,"Solicita reserva"), (1,2,"Inserción condicionada"), (2,3,"Aviso para revisión"),
        (3,1,"Confirma solicitud"), (1,2,"Cambia estado"), (2,0,"Aviso y plazo")]):
        y=74-i*10.5
        arrow(ax,xs[start],y,xs[end],y)
        ax.text((xs[start]+xs[end])/2,y+2.1,label,ha="center",fontsize=8.8,color=INK,
                bbox=dict(facecolor="white",edgecolor="none",pad=1))
    save(fig, "secuencia")

    fig, ax = canvas(8.0, 3.7)
    box(ax, 50, 50, 24, 20, "reservations\nID y período", True)
    entities = [(15,76,"users\ncliente"),(15,50,"vehicles\nunidad"),(15,24,"locations\npuntos"),
                (84,76,"driver_documents\nlicencia"),(84,50,"status history\ntransiciones"),
                (84,24,"notifications\navisos")]
    for x,y,label in entities:
        box(ax,x,y,27,16,label,size=9.5)
        arrow(ax, 38 if x<50 else 62, 50+(y-50)*0.22, 28.5 if x<50 else 70.5, y)
    save(fig, "datos")

if __name__ == "__main__":
    main()
