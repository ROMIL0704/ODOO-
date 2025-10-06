import { useRef } from "@web/owl2/utils";
import { Component, onMounted, onWillStart, onWillUnmount } from "@odoo/owl";
import { useCamera } from "@hr_attendance/components/hooks/use_camera";

export class AttendanceVideoStream extends Component {
    static template = "hr_attendance.AttendanceVideoStream";
    static props = {
        height: { type: Number },
        width: { type: Number },
        expose: { type: Function, optional: true },
        onStreamStateChange: { type: Function, optional: true },
    };

    setup() {
        this.attendanceVideo = useRef("attendanceVideo");
        this.camera = useCamera({
            width: this.props.width,
            height: this.props.height,
        });
        this.cameraApi = {
            capture: () => this.camera.capturePicture(),
            stop: () => this.camera.stop(),
        };

        onWillStart(async () => {
            await this.camera.start();
            this.streamAvailable = this.camera?.isStreamAvailable();
            debugger;
            this.props.onStreamStateChange?.(this.streamAvailable);
        });
        onMounted(async () => {
            await this.camera.attachStreamToVideo(this.attendanceVideo.el);
            this.props.expose?.(this.cameraApi);
        });
        onWillUnmount(() => {
            this.props.expose?.(null);
            this.props.onStreamStateChange?.(false);
        });
    }
}
